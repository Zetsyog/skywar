import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AccountsServer, Browser, fakeProvider, startAccountsServer } from "./accounts.ts";

let server: AccountsServer;
let browser: Browser;

beforeEach(async () => {
    server = await startAccountsServer({
        providers: [fakeProvider("discord", { alice: { subject: "a-1", name: "Alice", email: null } })],
    });
    browser = new Browser(server.base);
    await browser.post("/auth/dev", { name: "Carol" });
});

afterEach(async () => {
    await server.close();
});

describe("me", () => {
    it("needs a session", async () => {
        const anonymous = new Browser(server.base);
        for (const path of ["/me", "/me/identities", "/me/sessions"]) {
            expect((await anonymous.get(path)).status, path).toBe(401);
        }
        expect((await anonymous.request("PATCH", "/me", { displayName: "Eve" })).status).toBe(401);
    });

    it("renames the account, unless another has the name", async () => {
        const renamed = await browser.request("PATCH", "/me", { displayName: "Caroline" });
        expect(renamed.body?.data).toMatchObject({ attributes: { displayName: "Caroline" } });
        await new Browser(server.base).post("/auth/dev", { name: "Dave" });
        expect((await browser.request("PATCH", "/me", { displayName: "dave" })).status).toBe(409);
        expect((await browser.request("PATCH", "/me", { displayName: "  " })).status).toBe(400);
        // Its own name in another case is its own
        expect((await browser.request("PATCH", "/me", { displayName: "CAROLINE" })).status).toBe(200);
    });

    it("lists the identities and unlinks one, but never the last", async () => {
        await browser.oauth("discord", "alice", "/auth/link/discord");
        const listed = await browser.get("/me/identities");
        expect(listed.body?.data).toMatchObject([
            { id: "dev:carol", attributes: { provider: "dev", name: "Carol" } },
            { id: "discord:a-1", attributes: { provider: "discord", name: "Alice" } },
        ]);
        expect((await browser.request("DELETE", "/me/identities/dev/carol")).status).toBe(200);
        expect((await browser.request("DELETE", "/me/identities/discord/a-1")).status).toBe(409);
        expect((await browser.request("DELETE", "/me/identities/github/x")).status).toBe(404);
        expect((await browser.get("/me/identities")).body?.data).toHaveLength(1);
    });

    it("lists the sessions, the current one marked, and revokes one", async () => {
        const phone = new Browser(server.base);
        await phone.post("/auth/dev", { name: "Carol" });
        const sessions = (await browser.get("/me/sessions")).body?.data as {
            id: string;
            attributes: { current: boolean; userAgent: string };
        }[];
        expect(sessions).toHaveLength(2);
        expect(sessions.filter((s) => s.attributes.current)).toHaveLength(1);
        expect(sessions[0]?.attributes.userAgent).toBe("test browser");

        const other = sessions.find((s) => !s.attributes.current);
        expect((await browser.request("DELETE", `/me/sessions/${other?.id ?? ""}`)).status).toBe(200);
        expect((await phone.get("/me")).status).toBe(401);
        expect((await browser.get("/me")).status).toBe(200);
        expect((await browser.request("DELETE", "/me/sessions/9999")).status).toBe(404);
    });

    it("logs every other browser out", async () => {
        const phone = new Browser(server.base);
        const tablet = new Browser(server.base);
        await phone.post("/auth/dev", { name: "Carol" });
        await tablet.post("/auth/dev", { name: "Carol" });
        expect((await browser.request("DELETE", "/me/sessions")).status).toBe(200);
        expect((await phone.get("/me")).status).toBe(401);
        expect((await tablet.get("/me")).status).toBe(401);
        expect((await browser.get("/me/sessions")).body?.data).toHaveLength(1);
    });

    it("forgets an expired session, and clears its cookie", async () => {
        await server.db.query("UPDATE sessions SET expires_at = now() - interval '1 second'");
        expect((await browser.get("/me")).status).toBe(401);
        expect(browser.cookies.has("skywar_session")).toBe(false);
        expect(await server.context.sessions.purge()).toBe(1);
    });

    it("keeps a session in use for longer", async () => {
        await server.db.query(
            "UPDATE sessions SET last_seen_at = now() - interval '2 hours', expires_at = now() + interval '1 day'",
        );
        expect((await browser.get("/me")).status).toBe(200);
        const [row] = await server.db.query<{ days: number }>(
            "SELECT extract(day FROM expires_at - now())::integer AS days FROM sessions",
        );
        expect(row?.days).toBeGreaterThanOrEqual(29);
    });
});
