import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FAKE_GAME_BASE, seedDevAccount } from "../src/platform/dev/devAccounts.ts";
import { type AccountsServer, Browser, startAccountsServer } from "./accounts.ts";

let server: AccountsServer;

beforeEach(async () => {
    server = await startAccountsServer({
        onDevLogin: (account) => seedDevAccount(server.db, server.context, account),
    });
});

afterEach(async () => {
    await server.close();
});

describe("the dev accounts' made-up data", () => {
    it("gives a dev account ended games, credits and mail, once", async () => {
        const browser = new Browser(server.base);
        await browser.post("/auth/dev", { name: "Carol" });
        const me = await browser.get("/me");
        const meta = (me.body?.data as { meta: { credits: number; unreadMail: number; currentGame: unknown } }).meta;
        expect(meta.credits).toBeGreaterThanOrEqual(500 + 12 * 10);
        expect(meta.unreadMail).toBeGreaterThan(0);
        expect(meta.currentGame).toBeNull();

        const games = await browser.get("/me/games");
        const rows = games.body?.data as { id: string; attributes: { result: string | null } }[];
        expect(rows).toHaveLength(12);
        expect(rows.every((g) => g.attributes.result !== null && Number(g.id) >= FAKE_GAME_BASE)).toBe(true);
        expect((await browser.get(`/results/${rows[0]!.id}`)).status).toBe(200);
        expect((await browser.get("/mail")).body?.data).toHaveLength(15);

        // A second login adds nothing
        await new Browser(server.base).post("/auth/dev", { name: "Carol" });
        expect((await browser.get("/me/games")).body?.data).toHaveLength(12);
    });

    it("gives two accounts games that do not share an id", async () => {
        const carol = new Browser(server.base);
        await carol.post("/auth/dev", { name: "Carol" });
        const dave = new Browser(server.base);
        await dave.post("/auth/dev", { name: "Dave" });
        const ids = async (b: Browser) => ((await b.get("/me/games")).body?.data as { id: string }[]).map((g) => g.id);
        expect(new Set([...(await ids(carol)), ...(await ids(dave))]).size).toBe(24);
    });
});
