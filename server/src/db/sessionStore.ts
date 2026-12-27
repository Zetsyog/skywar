import type { Db, Queryable } from "./db.ts";

/** A browser logged in to an account */
export interface Session {
    id: number;
    accountId: number;
    createdAt: Date;
    lastSeenAt: Date;
    expiresAt: Date;
    userAgent: string | null;
}

interface SessionRow {
    id: number;
    account_id: number;
    created_at: Date;
    last_seen_at: Date;
    expires_at: Date;
    user_agent: string | null;
}

const COLUMNS = "id, account_id, created_at, last_seen_at, expires_at, user_agent";

function toSession(row: SessionRow): Session {
    return {
        id: row.id,
        accountId: row.account_id,
        createdAt: row.created_at,
        lastSeenAt: row.last_seen_at,
        expiresAt: row.expires_at,
        userAgent: row.user_agent,
    };
}

/** The sessions, found by the SHA-256 of their cookie's token: the table never holds a token itself */
export class SessionStore {
    constructor(private readonly db: Db) {}

    async create(tokenHash: string, accountId: number, expiresAt: Date, userAgent: string | null): Promise<Session> {
        const [row] = await this.db.query<SessionRow>(
            `INSERT INTO sessions (token_hash, account_id, expires_at, user_agent) VALUES ($1, $2, $3, $4)
             RETURNING ${COLUMNS}`,
            [tokenHash, accountId, expiresAt, userAgent],
        );
        if (!row) throw new Error("INSERT … RETURNING gave no row");
        return toSession(row);
    }

    /** @returns the session of the token, unless it expired */
    async byToken(tokenHash: string): Promise<Session | undefined> {
        const [row] = await this.db.query<SessionRow>(
            `SELECT ${COLUMNS} FROM sessions WHERE token_hash = $1 AND expires_at > now()`,
            [tokenHash],
        );
        return row && toSession(row);
    }

    /** Note that the session was used now, and keep it until expiresAt */
    async touch(id: number, expiresAt: Date): Promise<void> {
        await this.db.query("UPDATE sessions SET last_seen_at = now(), expires_at = $2 WHERE id = $1", [id, expiresAt]);
    }

    /** @returns the account's sessions not expired, the last used first */
    async list(accountId: number): Promise<Session[]> {
        const rows = await this.db.query<SessionRow>(
            `SELECT ${COLUMNS} FROM sessions WHERE account_id = $1 AND expires_at > now()
             ORDER BY last_seen_at DESC, id DESC`,
            [accountId],
        );
        return rows.map(toSession);
    }

    /** @returns whether the account had that session */
    async revoke(accountId: number, id: number): Promise<boolean> {
        const rows = await this.db.query("DELETE FROM sessions WHERE account_id = $1 AND id = $2 RETURNING 1", [
            accountId,
            id,
        ]);
        return rows.length > 0;
    }

    /** Log out every session of the account but one @returns how many */
    async revokeOthers(accountId: number, keepId: number): Promise<number> {
        const rows = await this.db.query("DELETE FROM sessions WHERE account_id = $1 AND id <> $2 RETURNING 1", [
            accountId,
            keepId,
        ]);
        return rows.length;
    }

    /** Log out every session of the account, e.g. when it is banned @returns how many */
    async revokeAll(accountId: number, tx?: Queryable): Promise<number> {
        const rows = await (tx ?? this.db).query("DELETE FROM sessions WHERE account_id = $1 RETURNING 1", [accountId]);
        return rows.length;
    }

    async revokeToken(tokenHash: string): Promise<void> {
        await this.db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
    }

    /** @returns how many expired sessions were deleted */
    async purge(): Promise<number> {
        const rows = await this.db.query("DELETE FROM sessions WHERE expires_at <= now() RETURNING 1");
        return rows.length;
    }
}
