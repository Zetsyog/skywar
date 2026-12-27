import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AccountStore, DisplayNameTakenError, IdentityTakenError } from "../src/db/accountStore.ts";
import type { Db } from "../src/db/db.ts";
import { testDb } from "./db.ts";

const ALICE = { provider: "discord", subject: "a-1", name: "Alice", email: "alice@example.org" };

let db: Db;
let store: AccountStore;

beforeEach(async () => {
    db = await testDb();
    store = new AccountStore(db);
});

afterEach(async () => {
    await db.close();
});

describe("AccountStore", () => {
    it("creates an account with its identity, found by either", async () => {
        const account = await store.create("Alice", ALICE);
        expect(account).toMatchObject({ displayName: "Alice", email: "alice@example.org" });
        expect(await store.byIdentity("discord", "a-1")).toEqual(account);
        expect(await store.byId(account.id)).toEqual(account);
        expect(await store.byIdentity("discord", "nobody")).toBeUndefined();
    });

    it("keeps the display names unique whatever the case, and creates nothing when taken", async () => {
        await store.create("Alice", ALICE);
        await expect(store.create("aLiCe", { ...ALICE, subject: "a-2" })).rejects.toThrow(DisplayNameTakenError);
        expect(await store.byIdentity("discord", "a-2")).toBeUndefined();
        expect(await store.isNameTaken("ALICE")).toBe(true);
    });

    it("refuses an identity another account has", async () => {
        await store.create("Alice", ALICE);
        await expect(store.create("Bob", ALICE)).rejects.toThrow(IdentityTakenError);
        const bob = await store.create("Bob", { ...ALICE, subject: "b-1" });
        await expect(store.link(bob.id, ALICE)).rejects.toThrow(IdentityTakenError);
    });

    it("refreshes an identity linked again to its own account", async () => {
        const account = await store.create("Alice", ALICE);
        await store.link(account.id, { ...ALICE, name: "Alicia" });
        expect(await store.identities(account.id)).toMatchObject([{ name: "Alicia" }]);
    });

    it("completes a signup once, and not after it expired", async () => {
        await store.createSignup("h1", ALICE, new Date(Date.now() + 60_000));
        expect(await store.signup("h1")).toEqual(ALICE);
        expect(await store.completeSignup("h1", "Alice")).toMatchObject({ displayName: "Alice" });
        expect(await store.completeSignup("h1", "Alice")).toBeUndefined();

        await store.createSignup("h2", { ...ALICE, subject: "a-2" }, new Date(Date.now() - 1));
        expect(await store.signup("h2")).toBeUndefined();
        expect(await store.completeSignup("h2", "Alice2")).toBeUndefined();
        expect(await store.purgeSignups()).toBe(1);
    });

    it("keeps a signup whose name was taken, for another try", async () => {
        await store.create("Alice", ALICE);
        await store.createSignup("h1", { ...ALICE, subject: "a-2" }, new Date(Date.now() + 60_000));
        await expect(store.completeSignup("h1", "alice")).rejects.toThrow(DisplayNameTakenError);
        expect(await store.completeSignup("h1", "Alice2")).toMatchObject({ displayName: "Alice2" });
    });

    it("unlinks an identity but never the last one", async () => {
        const account = await store.create("Alice", ALICE);
        await store.link(account.id, { ...ALICE, provider: "github", subject: "9" });
        expect(await store.unlink(account.id, "github", "nope")).toBe("missing");
        expect(await store.unlink(account.id, "github", "9")).toBe("unlinked");
        expect(await store.unlink(account.id, "discord", "a-1")).toBe("last");
        expect(await store.identities(account.id)).toHaveLength(1);
    });
});
