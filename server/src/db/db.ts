import pg from "pg";

/** What runs SQL: the database, or a transaction of it */
export interface Queryable {
    /** Run one statement with `$1`… parameters @returns its rows */
    query<R extends object = Record<string, unknown>>(text: string, params?: unknown[]): Promise<R[]>;
}

/**
 * The database the server keeps its games in: PostgreSQL through `pg` (connectPostgres), or PGlite in the tests
 * (test/db.ts). Only this interface goes past `db/`.
 */
export interface Db extends Queryable {
    /** Run fn in a transaction: committed when it resolves, rolled back when it throws */
    transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
    close(): Promise<void>;
}

/** @returns a pool of connections to the database at the URL (`postgres://…`) */
export function connectPostgres(url: string): Db {
    const pool = new pg.Pool({ connectionString: url, max: 4 });
    const on = (client: pg.Pool | pg.PoolClient): Queryable => ({
        async query<R extends object>(text: string, params: unknown[] = []) {
            return (await client.query<R>(text, params)).rows;
        },
    });
    return {
        ...on(pool),
        async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
            const client = await pool.connect();
            try {
                await client.query("BEGIN");
                const result = await fn(on(client));
                await client.query("COMMIT");
                return result;
            } catch (e) {
                await client.query("ROLLBACK");
                throw e;
            } finally {
                client.release();
            }
        },
        close: () => pool.end(),
    };
}

/**
 * @returns whether the error is PostgreSQL refusing a row that a unique index already has (pg and PGlite both
 * give the SQLSTATE and the index)
 * @param constraint the index, when only that one is meant
 */
export function isUniqueViolation(e: unknown, constraint?: string): boolean {
    if (typeof e !== "object" || e === null) return false;
    const { code, constraint: name } = e as { code?: unknown; constraint?: unknown };
    return code === "23505" && (constraint === undefined || name === constraint);
}
