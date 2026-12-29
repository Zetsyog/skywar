import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/** The variables an instance must set, and none of the optional ones */
const BASE_ENV: Record<string, string | undefined> = {
    DATABASE_URL: "postgres://localhost/test",
    PUBLIC_URL: "",
    DEV_LOGIN: "",
    ADMIN_ACCOUNTS: "",
    STATIC_DIR: "",
    LOG_LEVEL: "",
    LOG_FILE: "",
    LOG_DIR: "",
    ...Object.fromEntries(
        ["DISCORD", "GITHUB", "GOOGLE", "OIDC"].flatMap((p) =>
            ["CLIENT_ID", "CLIENT_SECRET", "ISSUER", "NAME"].map((v) => [`${p}_${v}`, ""]),
        ),
    ),
};

/** serverConfig is read from the environment once, when its module loads */
async function loadConfig(env: Record<string, string | undefined>) {
    vi.resetModules();
    for (const [name, value] of Object.entries({ ...BASE_ENV, ...env })) vi.stubEnv(name, value);
    return (await import("../src/config.ts")).serverConfig;
}

afterEach(() => {
    vi.unstubAllEnvs();
});

describe("server config", () => {
    it("uses fast dev defaults outside production", async () => {
        const config = await loadConfig({ NODE_ENV: "development", TICK_DURATION: "", DEV_SEED: undefined });
        expect(config).toMatchObject({ isProduction: false, devSeed: true, tickDuration: 5, timeFactor: 0.01 });
    });

    it("uses real-time defaults in production", async () => {
        const config = await loadConfig({
            NODE_ENV: "production",
            PUBLIC_URL: "https://x.org",
            TICK_DURATION: "",
            DEV_SEED: undefined,
        });
        expect(config).toMatchObject({ isProduction: true, devSeed: false, tickDuration: 60, timeFactor: 1 });
    });

    it("reads numbers and booleans from the environment", async () => {
        const config = await loadConfig({ PORT: "8080", DEV_SEED: "true", TIME_FACTOR: "0.5", GAME_SEED: "abc" });
        expect(config).toMatchObject({ port: 8080, devSeed: true, timeFactor: 0.5, seed: "abc" });
    });

    it("gives players 30 minutes to choose an island, unless told otherwise", async () => {
        expect((await loadConfig({ SETTLE_TIMEOUT: "" })).settleTimeout).toBe(30);
        expect((await loadConfig({ SETTLE_TIMEOUT: "0" })).settleTimeout).toBe(0);
    });

    it("treats anything but 1 and true as false", async () => {
        expect((await loadConfig({ DEV_SEED: "yes" })).devSeed).toBe(false);
        expect((await loadConfig({ DEV_SEED: "TRUE" })).devSeed).toBe(true);
    });

    it("counts the reverse proxies to trust, and never trusts them all", async () => {
        expect((await loadConfig({ TRUST_PROXY: "" })).trustProxy).toBe(0);
        expect((await loadConfig({ TRUST_PROXY: "false" })).trustProxy).toBe(0);
        expect((await loadConfig({ TRUST_PROXY: "1" })).trustProxy).toBe(1);
        expect((await loadConfig({ TRUST_PROXY: "true" })).trustProxy).toBe(1);
        expect((await loadConfig({ TRUST_PROXY: "2" })).trustProxy).toBe(2);
        await expect(loadConfig({ TRUST_PROXY: "-1" })).rejects.toThrow("TRUST_PROXY must be the number");
    });

    it("refuses a number variable that is not a number", async () => {
        await expect(loadConfig({ PORT: "eighty" })).rejects.toThrow('PORT must be a number, got "eighty"');
    });

    it("needs a database", async () => {
        await expect(loadConfig({ DATABASE_URL: "" })).rejects.toThrow("DATABASE_URL is not set");
    });

    it("needs the public URL in production, and keeps only its origin", async () => {
        await expect(loadConfig({ NODE_ENV: "production" })).rejects.toThrow("PUBLIC_URL is not set");
        expect((await loadConfig({ NODE_ENV: "development" })).auth.publicUrl).toBe("http://localhost:5173");
        const config = await loadConfig({ NODE_ENV: "production", PUBLIC_URL: "https://sky.example.org/" });
        expect(config.auth.publicUrl).toBe("https://sky.example.org");
        await expect(loadConfig({ PUBLIC_URL: "sky.example.org" })).rejects.toThrow("PUBLIC_URL must be a URL");
    });

    it("has the dev login outside production only", async () => {
        expect((await loadConfig({ NODE_ENV: "development" })).auth.devLogin).toBe(true);
        expect((await loadConfig({ NODE_ENV: "production", PUBLIC_URL: "https://x.org" })).auth.devLogin).toBe(false);
        await expect(
            loadConfig({ NODE_ENV: "production", PUBLIC_URL: "https://x.org", DEV_LOGIN: "1" }),
        ).rejects.toThrow("DEV_LOGIN");
    });

    it("switches a provider on when its whole set is given", async () => {
        const config = await loadConfig({
            GITHUB_CLIENT_ID: "gid",
            GITHUB_CLIENT_SECRET: "gsecret",
            OIDC_ISSUER: "https://id.example.org/realms/sky/",
            OIDC_CLIENT_ID: "oid",
            OIDC_CLIENT_SECRET: "osecret",
        });
        expect(config.auth).toMatchObject({
            discord: undefined,
            github: { clientId: "gid", clientSecret: "gsecret" },
            oidc: { issuer: "https://id.example.org/realms/sky", name: "OpenID Connect" },
        });
    });

    it("refuses a provider half configured", async () => {
        await expect(loadConfig({ DISCORD_CLIENT_ID: "id" })).rejects.toThrow(
            "DISCORD_CLIENT_ID set but not DISCORD_CLIENT_SECRET",
        );
        await expect(
            loadConfig({ OIDC_ISSUER: "not a url", OIDC_CLIENT_ID: "a", OIDC_CLIENT_SECRET: "b" }),
        ).rejects.toThrow("OIDC_ISSUER must be a URL");
    });

    it("reads the admins as identities and emails", async () => {
        const config = await loadConfig({ ADMIN_ACCOUNTS: " github:123, Boss@Example.org ,,oidc:a:b " });
        expect(config.adminAccounts).toEqual({ identities: ["github:123", "oidc:a:b"], emails: ["boss@example.org"] });
        expect((await loadConfig({})).adminAccounts).toEqual({ identities: [], emails: [] });
        await expect(loadConfig({ ADMIN_ACCOUNTS: "github:1,alice" })).rejects.toThrow('ADMIN_ACCOUNTS lists "alice"');
    });

    it("checks the logging settings", async () => {
        expect((await loadConfig({ NODE_ENV: "development" })).log).toEqual({
            level: "debug",
            file: true,
            dir: "logs",
        });
        const config = await loadConfig({ LOG_LEVEL: "warn", LOG_FILE: "0", LOG_DIR: "/var/log/sky" });
        expect(config.log).toEqual({ level: "warn", file: false, dir: "/var/log/sky" });
        await expect(loadConfig({ LOG_LEVEL: "loud" })).rejects.toThrow("LOG_LEVEL must be one of error, warn");
    });

    it("takes a static folder only with both apps in it", async () => {
        const dir = mkdtempSync(path.join(tmpdir(), "skywar-static-"));
        try {
            expect((await loadConfig({})).staticDir).toBeUndefined();
            mkdirSync(path.join(dir, "web"));
            writeFileSync(path.join(dir, "web", "index.html"), "web");
            await expect(loadConfig({ STATIC_DIR: dir })).rejects.toThrow("client/index.html is not in it");
            mkdirSync(path.join(dir, "client"));
            writeFileSync(path.join(dir, "client", "index.html"), "client");
            expect((await loadConfig({ STATIC_DIR: dir })).staticDir).toBe(dir);
        } finally {
            rmSync(dir, { recursive: true });
        }
    });
});
