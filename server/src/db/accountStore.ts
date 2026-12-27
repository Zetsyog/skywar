import { type Db, isUniqueViolation, type Queryable } from "./db.ts";

export interface Account {
    id: number;
    displayName: string;
    email: string | null;
    createdAt: Date;
}

/** Who a provider says logged in */
export interface ExternalProfile {
    provider: string;
    /** The provider's id of the user */
    subject: string;
    /** Their name at the provider */
    name: string;
    /** Only when the provider verified it */
    email: string | null;
}

export interface Identity extends ExternalProfile {
    accountId: number;
    createdAt: Date;
}

/** An OAuth login waiting for the display name of its account */
export type Signup = ExternalProfile;

/** The display name is another account's, whatever the case */
export class DisplayNameTakenError extends Error {
    constructor(displayName: string) {
        super(`The name ${displayName} is already taken`);
    }
}

/** The identity already logs in to another account */
export class IdentityTakenError extends Error {
    constructor(provider: string) {
        super(`This ${provider} account is already linked to another account`);
    }
}

interface AccountRow {
    id: number;
    display_name: string;
    email: string | null;
    created_at: Date;
}

interface IdentityRow {
    provider: string;
    subject: string;
    account_id: number;
    name: string;
    email: string | null;
    created_at: Date;
}

const ACCOUNT_COLUMNS = "id, display_name, email, created_at";

function toAccount(row: AccountRow): Account {
    return { id: row.id, displayName: row.display_name, email: row.email, createdAt: row.created_at };
}

function toIdentity(row: IdentityRow): Identity {
    return {
        provider: row.provider,
        subject: row.subject,
        accountId: row.account_id,
        name: row.name,
        email: row.email,
        createdAt: row.created_at,
    };
}

/** The accounts, the identities they log in with, and the signups waiting for a name */
export class AccountStore {
    constructor(private readonly db: Db) {}

    async byId(id: number): Promise<Account | undefined> {
        const [row] = await this.db.query<AccountRow>(`SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE id = $1`, [id]);
        return row && toAccount(row);
    }

    /** @returns the account the identity logs in to, if any */
    async byIdentity(provider: string, subject: string): Promise<Account | undefined> {
        const [row] = await this.db.query<AccountRow>(
            `SELECT a.id, a.display_name, a.email, a.created_at FROM accounts a
             JOIN identities i ON i.account_id = a.id WHERE i.provider = $1 AND i.subject = $2`,
            [provider, subject],
        );
        return row && toAccount(row);
    }

    /** @returns whether an account has the name, whatever the case */
    async isNameTaken(displayName: string): Promise<boolean> {
        const rows = await this.db.query("SELECT 1 FROM accounts WHERE lower(display_name) = lower($1)", [displayName]);
        return rows.length > 0;
    }

    /**
     * Create an account that logs in with the identity
     * @throws DisplayNameTakenError, IdentityTakenError
     */
    async create(displayName: string, profile: ExternalProfile, tx?: Queryable): Promise<Account> {
        const run = async (q: Queryable) => {
            const [row] = await q.query<AccountRow>(
                `INSERT INTO accounts (display_name, email) VALUES ($1, $2) RETURNING ${ACCOUNT_COLUMNS}`,
                [displayName, profile.email],
            );
            if (!row) throw new Error("INSERT … RETURNING gave no row");
            await this.insertIdentity(q, row.id, profile);
            return toAccount(row);
        };
        try {
            return tx ? await run(tx) : await this.db.transaction(run);
        } catch (e) {
            if (isUniqueViolation(e, "accounts_display_name")) throw new DisplayNameTakenError(displayName);
            throw e;
        }
    }

    /** @throws DisplayNameTakenError */
    async rename(accountId: number, displayName: string): Promise<Account | undefined> {
        try {
            const [row] = await this.db.query<AccountRow>(
                `UPDATE accounts SET display_name = $2 WHERE id = $1 RETURNING ${ACCOUNT_COLUMNS}`,
                [accountId, displayName],
            );
            return row && toAccount(row);
        } catch (e) {
            if (isUniqueViolation(e, "accounts_display_name")) throw new DisplayNameTakenError(displayName);
            throw e;
        }
    }

    /** Keep the name and email the provider gives now */
    async refreshIdentity(profile: ExternalProfile): Promise<void> {
        await this.db.query("UPDATE identities SET name = $3, email = $4 WHERE provider = $1 AND subject = $2", [
            profile.provider,
            profile.subject,
            profile.name,
            profile.email,
        ]);
    }

    /**
     * Let the account log in with the identity too. Linking it again to its own account only refreshes it.
     * @returns whether the identity is new to the account
     * @throws IdentityTakenError when it logs in to another account
     */
    async link(accountId: number, profile: ExternalProfile): Promise<boolean> {
        const owner = await this.byIdentity(profile.provider, profile.subject);
        if (owner?.id === accountId) {
            await this.refreshIdentity(profile);
            return false;
        }
        if (owner) throw new IdentityTakenError(profile.provider);
        await this.insertIdentity(this.db, accountId, profile);
        return true;
    }

    /** @returns the identities of the account, oldest first */
    async identities(accountId: number): Promise<Identity[]> {
        const rows = await this.db.query<IdentityRow>(
            "SELECT * FROM identities WHERE account_id = $1 ORDER BY created_at, provider, subject",
            [accountId],
        );
        return rows.map(toIdentity);
    }

    /**
     * Stop the identity logging in to the account
     * @returns "last" when it is the account's only one, which is kept: the account could no longer log in
     */
    async unlink(accountId: number, provider: string, subject: string): Promise<"unlinked" | "last" | "missing"> {
        return this.db.transaction(async (tx) => {
            // Locks the account's identities, so two unlinks at once cannot leave it with none
            const rows = await tx.query<{ provider: string; subject: string }>(
                "SELECT provider, subject FROM identities WHERE account_id = $1 FOR UPDATE",
                [accountId],
            );
            if (!rows.some((r) => r.provider === provider && r.subject === subject)) return "missing";
            if (rows.length === 1) return "last";
            await tx.query("DELETE FROM identities WHERE provider = $1 AND subject = $2", [provider, subject]);
            return "unlinked";
        });
    }

    /** Keep an OAuth login until its account gets a name, at the latest until expiresAt */
    async createSignup(tokenHash: string, profile: ExternalProfile, expiresAt: Date): Promise<void> {
        await this.db.query(
            `INSERT INTO signups (token_hash, provider, subject, name, email, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [tokenHash, profile.provider, profile.subject, profile.name, profile.email, expiresAt],
        );
    }

    /** @returns the signup, unless it expired */
    async signup(tokenHash: string): Promise<Signup | undefined> {
        const [row] = await this.db.query<Omit<IdentityRow, "account_id" | "created_at">>(
            "SELECT provider, subject, name, email FROM signups WHERE token_hash = $1 AND expires_at > now()",
            [tokenHash],
        );
        return row && { provider: row.provider, subject: row.subject, name: row.name, email: row.email };
    }

    /**
     * Create the account of a signup and forget the signup, in one transaction
     * @returns undefined when there is no such signup (or it expired)
     * @throws DisplayNameTakenError, IdentityTakenError
     */
    async completeSignup(tokenHash: string, displayName: string): Promise<Account | undefined> {
        try {
            return await this.db.transaction(async (tx) => {
                const [row] = await tx.query<Omit<IdentityRow, "account_id" | "created_at">>(
                    `DELETE FROM signups WHERE token_hash = $1 AND expires_at > now()
                     RETURNING provider, subject, name, email`,
                    [tokenHash],
                );
                if (!row) return undefined;
                return this.create(displayName, row, tx);
            });
        } catch (e) {
            if (isUniqueViolation(e, "accounts_display_name")) throw new DisplayNameTakenError(displayName);
            throw e;
        }
    }

    async deleteSignup(tokenHash: string): Promise<void> {
        await this.db.query("DELETE FROM signups WHERE token_hash = $1", [tokenHash]);
    }

    /** @returns how many expired signups were deleted */
    async purgeSignups(): Promise<number> {
        const rows = await this.db.query("DELETE FROM signups WHERE expires_at <= now() RETURNING 1");
        return rows.length;
    }

    /** @throws IdentityTakenError when another account has it */
    private async insertIdentity(q: Queryable, accountId: number, profile: ExternalProfile): Promise<void> {
        try {
            await q.query(
                "INSERT INTO identities (provider, subject, account_id, name, email) VALUES ($1, $2, $3, $4, $5)",
                [profile.provider, profile.subject, accountId, profile.name, profile.email],
            );
        } catch (e) {
            if (isUniqueViolation(e, "identities_pkey")) throw new IdentityTakenError(profile.provider);
            throw e;
        }
    }
}
