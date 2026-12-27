import type { Db, Queryable } from "./db.ts";

/** Why an account gained or spent credits */
export type CreditReason = "devSeed" | "gamePlayed" | "gameWon";

/** The credits of the accounts (`credit_ledger`): rows are only added, never changed */
export class CreditStore {
    constructor(private readonly db: Db) {}

    /** Add credits to the account (or take them, with a negative amount) */
    async add(
        accountId: number,
        amount: number,
        reason: CreditReason,
        options: { gameId?: number; at?: Date; tx?: Queryable } = {},
    ): Promise<void> {
        await (options.tx ?? this.db).query(
            `INSERT INTO credit_ledger (account_id, amount, reason, game_id, created_at)
             VALUES ($1, $2, $3, $4, coalesce($5, now()))`,
            [accountId, amount, reason, options.gameId ?? null, options.at ?? null],
        );
    }

    async balance(accountId: number): Promise<number> {
        const [row] = await this.db.query<{ n: string }>(
            "SELECT coalesce(sum(amount), 0) AS n FROM credit_ledger WHERE account_id = $1",
            [accountId],
        );
        return Number(row?.n ?? 0);
    }

    /** @returns whether the account has a row of that reason */
    async hasAny(accountId: number, reason: CreditReason): Promise<boolean> {
        const rows = await this.db.query("SELECT 1 FROM credit_ledger WHERE account_id = $1 AND reason = $2 LIMIT 1", [
            accountId,
            reason,
        ]);
        return rows.length > 0;
    }
}
