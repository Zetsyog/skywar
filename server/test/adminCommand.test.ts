import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AccountStore } from "../src/db/accountStore.ts";
import { AdminStore } from "../src/db/adminStore.ts";
import type { Db } from "../src/db/db.ts";
import { ADMIN_USAGE, runAdminCommand } from "../src/platform/admin/adminCommand.ts";
import { testDb } from "./db.ts";

let db: Db;
let accounts: AccountStore;

beforeEach(async () => {
    db = await testDb();
    accounts = new AccountStore(db);
});

afterEach(async () => {
    await db.close();
});

const profile = (name: string) => ({ provider: "dev", subject: name.toLowerCase(), name, email: null });

describe("npm run admin", () => {
    it("gives the role by name or id, takes it away, lists who has it, and logs it", async () => {
        const ada = await accounts.create("Ada", profile("Ada"));
        const bob = await accounts.create("Bob Two", profile("Bob"));
        expect(await runAdminCommand(db, ["grant", "ada"])).toEqual({
            ok: true,
            output: `Ada (account ${ada.id.toString()}) now has the admin role\n`,
        });
        expect((await runAdminCommand(db, ["grant", "Bob", "Two"])).ok).toBe(true);
        expect((await runAdminCommand(db, ["list"])).output).toBe(
            `${ada.id.toString()}\tAda\n${bob.id.toString()}\tBob Two\n`,
        );
        expect((await runAdminCommand(db, ["revoke", bob.id.toString()])).ok).toBe(true);
        expect((await accounts.byId(bob.id))?.isAdmin).toBe(false);
        const log = (await new AdminStore(db).log(1)).rows;
        expect(log.map((e) => [e.admin, e.action, e.target.id])).toEqual([
            [null, "revokeAdmin", bob.id],
            [null, "grantAdmin", bob.id],
            [null, "grantAdmin", ada.id],
        ]);
    });

    it("says how to use it, and what it cannot find", async () => {
        expect(await runAdminCommand(db, [])).toEqual({ ok: false, output: ADMIN_USAGE });
        expect(await runAdminCommand(db, ["grant"])).toEqual({ ok: false, output: ADMIN_USAGE });
        expect(await runAdminCommand(db, ["grant", "Nobody"])).toMatchObject({ ok: false });
        expect((await runAdminCommand(db, ["list"])).output).toBe("no account has the admin role\n");
    });
});
