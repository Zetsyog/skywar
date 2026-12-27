import { PGlite, type Transaction } from "@electric-sql/pglite";
import type { Db, Queryable } from "../src/db/db.ts";
import { migrate } from "../src/db/migrations.ts";

/** @returns an empty PostgreSQL in memory (PGlite), as a Db; migrated unless told not to */
export async function testDb(migrated = true): Promise<Db> {
    const pg = await PGlite.create();
    const on = (client: PGlite | Transaction): Queryable => ({
        async query<R extends object>(text: string, params: unknown[] = []) {
            return (await client.query<R>(text, params)).rows;
        },
    });
    const db: Db = {
        ...on(pg),
        transaction: (fn) => pg.transaction((tx) => fn(on(tx))),
        close: () => pg.close(),
    };
    if (migrated) await migrate(db);
    return db;
}
