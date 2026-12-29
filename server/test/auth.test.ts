import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AccountsServer, Browser, fakeProvider, PUBLIC_URL, startAccountsServer } from "./accounts.ts";

const ALICE = { subject: "a-1", name: "Alice", email: "alice@example.org" };
const BOB = { subject: "b-1", name: "x", email: null };

let server: AccountsServer;
let browser: Browser;

async function start(options: Parameters<typeof startAccountsServer>[0] = {}) {
    server = await startAccountsServer({
        providers: [fakeProvider("discord", { alice: ALICE, bob: BOB }), fakeProvider("github", { alice2: ALICE })],
        ...options,
    });
    browser = new Browser(server.base);
}

beforeEach(async () => {
    await start();
});

afterEach(async () => {
    await server.close();
});

describe("auth: providers", () => {
    it("lists the configured providers and the dev login", async () => {
        const { body } = await browser.get("/auth/providers");
        expect(body?.data).toMatchObject({
            attributes: {
                providers: [
                    { id: "discord", label: "Fake discord" },
                    { id: "github", label: "Fake github" },
                ],
                devLogin: true,
            },
        });
    });

    it("refuses a provider that is not configured", async () => {
        expect((await browser.get("/auth/login/google")).status).toBe(404);
    });
});

describe("auth: OAuth login", () => {
    it("sends a new identity to the welcome page, then creates its account with the name given", async () => {
        const callback = await browser.oauth("discord", "alice", "/auth/login/discord?return=/settings");
        expect(callback.status).toBe(303);
        expect(callback.location).toBe("/welcome?return=%2Fsettings");
        expect(browser.cookies.has("skywar_session")).toBe(false);

        const signup = await browser.get("/auth/signup");
        expect(signup.body?.data).toMatchObject({ attributes: { provider: "discord", suggestedName: "Alice" } });

        const created = await browser.post("/auth/signup", { displayName: "Alice the Brave" });
        expect(created.status).toBe(200);
        expect(created.body?.data).toMatchObject({
            type: "accounts",
            attributes: { displayName: "Alice the Brave", email: "alice@example.org" },
        });
        expect(browser.cookies.has("skywar_session")).toBe(true);
        expect(browser.cookies.has("skywar_signup")).toBe(false);
        expect((await browser.get("/me")).body?.data).toMatchObject({ attributes: { displayName: "Alice the Brave" } });
    });

    it("suggests no name when the provider's is not a display name", async () => {
        await browser.oauth("discord", "bob");
        expect((await browser.get("/auth/signup")).body?.data).toMatchObject({ attributes: { suggestedName: "" } });
    });

    it("logs a known identity in and goes back where the login started", async () => {
        await browser.signUp("discord", "alice", "Alice");
        const other = new Browser(server.base);
        const callback = await other.oauth("discord", "alice", "/auth/login/discord?return=/play/");
        expect(callback.location).toBe("/play/");
        expect((await other.get("/me")).body?.data).toMatchObject({ attributes: { displayName: "Alice" } });
    });

    it("goes back only to a path of the site", async () => {
        await browser.signUp("discord", "alice", "Alice");
        for (const back of ["//evil.test/x", "https://evil.test/", "/\\evil.test"]) {
            const callback = await browser.oauth("discord", "alice", `/auth/login/discord?return=${back}`);
            expect(callback.location, back).toBe("/");
        }
    });

    it("refuses a callback whose state is not the login's", async () => {
        const login = await browser.get("/auth/login/discord");
        expect(login.status).toBe(303);
        const callback = await browser.get("/auth/callback/discord?code=alice&state=forged");
        expect(callback.location).toBe("/login?error=state");
        // The login's cookie is gone: the real state no longer works either
        const state = new URL(login.location ?? "").searchParams.get("state") ?? "";
        expect((await browser.get(`/auth/callback/discord?code=alice&state=${state}`)).location).toBe(
            "/login?error=state",
        );
    });

    it("refuses a callback with no login started, or of another provider", async () => {
        expect((await browser.get("/auth/callback/discord?code=alice&state=x")).location).toBe("/login?error=state");
        const login = await browser.get("/auth/login/discord");
        const state = new URL(login.location ?? "").searchParams.get("state") ?? "";
        expect((await browser.get(`/auth/callback/github?code=alice2&state=${state}`)).location).toBe(
            "/login?error=state",
        );
    });

    it("says when the provider refuses the code or the user cancels", async () => {
        expect((await browser.oauth("discord", "nobody")).location).toBe("/login?error=provider");
        await browser.get("/auth/login/discord");
        expect((await browser.get("/auth/callback/discord?error=access_denied")).location).toBe(
            "/login?error=cancelled",
        );
    });

    it("refuses a name another account has, whatever the case", async () => {
        await browser.signUp("discord", "alice", "Alice");
        const other = new Browser(server.base);
        const taken = await other.signUp("discord", "bob", "ALICE");
        expect(taken.status).toBe(409);
        // The signup waits for another name
        expect((await other.post("/auth/signup", { displayName: "Bob" })).status).toBe(200);
    });

    it("refuses an invalid name, and a signup with no login", async () => {
        await browser.oauth("discord", "alice");
        expect((await browser.post("/auth/signup", { displayName: "a" })).status).toBe(400);
        expect((await browser.post("/auth/signup", { displayName: "<script>" })).status).toBe(400);
        expect((await new Browser(server.base).post("/auth/signup", { displayName: "Alice" })).status).toBe(404);
        expect((await new Browser(server.base).get("/auth/signup")).status).toBe(404);
    });
});

describe("auth: linking", () => {
    it("links another provider's account, which then logs in to the same account", async () => {
        await browser.signUp("discord", "alice", "Alice");
        const callback = await browser.oauth("github", "alice2", "/auth/link/github");
        expect(callback.location).toBe("/settings?linked=github");

        const other = new Browser(server.base);
        expect((await other.oauth("github", "alice2")).location).toBe("/");
        expect((await other.get("/me")).body?.data).toMatchObject({ attributes: { displayName: "Alice" } });
    });

    it("refuses an identity another account logs in with", async () => {
        await browser.signUp("discord", "alice", "Alice");
        const other = new Browser(server.base);
        await other.post("/auth/dev", { name: "Bob" });
        expect((await other.oauth("discord", "alice", "/auth/link/discord")).location).toBe("/settings?error=taken");
    });

    it("sends someone not logged in to the login page", async () => {
        expect((await browser.get("/auth/link/github")).location).toBe("/login?return=/settings");
    });
});

describe("auth: dev login and logout", () => {
    it("logs in as the account of the name, created the first time", async () => {
        const first = await browser.post("/auth/dev", { name: "Carol" });
        expect(first.status).toBe(200);
        const again = await new Browser(server.base).post("/auth/dev", { name: "carol" });
        expect(again.body?.data).toMatchObject({ id: (first.body?.data as { id: string }).id });
    });

    it("refuses a name an account of a provider has", async () => {
        await browser.signUp("discord", "alice", "Alice");
        expect((await new Browser(server.base).post("/auth/dev", { name: "Alice" })).status).toBe(409);
    });

    it("is off unless switched on", async () => {
        await server.close();
        await start({ devLogin: false });
        expect((await browser.post("/auth/dev", { name: "Carol" })).status).toBe(404);
        expect((await browser.get("/auth/providers")).body?.data).toMatchObject({ attributes: { devLogin: false } });
    });

    it("logs out: the session is gone, and its cookie", async () => {
        await browser.post("/auth/dev", { name: "Carol" });
        const token = browser.cookies.get("skywar_session");
        expect((await browser.post("/auth/logout")).status).toBe(200);
        expect(browser.cookies.has("skywar_session")).toBe(false);
        browser.cookies.set("skywar_session", token ?? "");
        expect((await browser.get("/me")).status).toBe(401);
    });
});

describe("auth: rate limit", () => {
    it("refuses logins past the limit", async () => {
        await server.close();
        await start({ loginLimit: 2 });
        expect((await browser.post("/auth/dev", { name: "Carol" })).status).toBe(200);
        expect((await browser.post("/auth/dev", { name: "Carol" })).status).toBe(200);
        expect((await browser.post("/auth/dev", { name: "Carol" })).status).toBe(429);
    });

    it("counts by the address the proxy saw, not by one the client made up", async () => {
        await server.close();
        server = await startAccountsServer({ loginLimit: 1 }, { trustProxy: 1 });
        const login = async (forwardedFor: string) => {
            const res = await fetch(`${server.base}/auth/dev`, {
                method: "POST",
                headers: { "content-type": "application/json", origin: PUBLIC_URL, "x-forwarded-for": forwardedFor },
                body: JSON.stringify({ name: "Carol" }),
            });
            return res.status;
        };
        expect(await login("203.0.113.1")).toBe(200);
        expect(await login("198.51.100.9, 203.0.113.1")).toBe(429);
        expect(await login("203.0.113.2")).toBe(200);
    });
});
