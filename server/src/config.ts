import { existsSync } from "node:fs";
import path from "node:path";
import { env, envBool, envNumber, logEnv } from "./env.ts";
import { parseAdminAccounts } from "./platform/admin/adminAccounts.ts";

/*
 * Server configuration read from the environment, checked when this module loads: a wrong value stops the server
 * with a message that names the variable. Everything has a default but DATABASE_URL, and PUBLIC_URL in production.
 */

/**
 * @returns the values of a group of variables that go together, or undefined when none is set
 * @throws Error when only some are set: a provider half configured is a mistake, not a provider switched off
 */
function envGroup<K extends string>(names: Record<K, string>): Record<K, string> | undefined {
    const keys = Object.keys(names) as K[];
    const values = Object.fromEntries(keys.map((k) => [k, env(names[k])])) as Record<K, string | undefined>;
    const set = keys.filter((k) => values[k] !== undefined);
    if (set.length === 0) return undefined;
    const missing = keys.filter((k) => values[k] === undefined).map((k) => names[k]);
    if (missing.length > 0) {
        const given = set.map((k) => names[k]).join(", ");
        throw new Error(`${given} set but not ${missing.join(", ")}: set them all, or none to leave it off`);
    }
    return values as Record<K, string>;
}

/** @returns the origin of the URL in the variable (no path, no trailing slash) */
function envUrl(name: string, fallback: string | undefined): string | undefined {
    const raw = env(name) ?? fallback;
    if (raw === undefined) return undefined;
    let url: URL;
    try {
        url = new URL(raw);
    } catch {
        throw new Error(`Environment variable ${name} must be a URL, got "${raw}"`);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error(`Environment variable ${name} must be an http or https URL, got "${raw}"`);
    }
    return url.origin;
}

/**
 * @returns how many reverse proxies TRUST_PROXY says are in front: a number, or true for 1 and false for 0. Never
 * "trust them all": the client could then choose its address, and get around the login rate limit
 */
function trustedProxies(): number {
    const raw = env("TRUST_PROXY")?.toLowerCase();
    if (raw === undefined || raw === "false") return 0;
    if (raw === "true") return 1;
    if (!/^\d+$/.test(raw)) {
        throw new Error(`Environment variable TRUST_PROXY must be the number of reverse proxies, got "${raw}"`);
    }
    return Number(raw);
}

/** The OAuth app an instance registered at a provider */
export interface OAuthAppConfig {
    clientId: string;
    clientSecret: string;
}

export interface OidcAppConfig extends OAuthAppConfig {
    /** The issuer URL: its `/.well-known/openid-configuration` gives the endpoints */
    issuer: string;
    /** What the login button says */
    name: string;
}

const isProduction = process.env.NODE_ENV === "production";

const databaseUrl = env("DATABASE_URL");
if (databaseUrl === undefined) {
    throw new Error(
        "DATABASE_URL is not set: the server keeps its games and accounts in PostgreSQL (postgres://…). " +
            "In dev, npm run db:start runs one and prints the URL to put in server/.env.",
    );
}

const publicUrl = envUrl("PUBLIC_URL", isProduction ? undefined : "http://localhost:5173");
if (publicUrl === undefined) {
    throw new Error("PUBLIC_URL is not set: the address players open the site at (https://…), needed in production");
}

const devLogin = envBool("DEV_LOGIN", !isProduction);
if (devLogin && isProduction) {
    throw new Error("DEV_LOGIN lets anyone log in as anyone: it cannot be on in production");
}

const oidc = envGroup({ issuer: "OIDC_ISSUER", clientId: "OIDC_CLIENT_ID", clientSecret: "OIDC_CLIENT_SECRET" });
// The issuer keeps its path: Keycloak and Authentik put the realm or the app there
if (oidc && !URL.canParse(oidc.issuer))
    throw new Error(`Environment variable OIDC_ISSUER must be a URL, got "${oidc.issuer}"`);

/** @returns the absolute folder of the built web and client apps, checked to hold both, or undefined */
function staticDir(): string | undefined {
    const raw = env("STATIC_DIR");
    if (raw === undefined) return undefined;
    const dir = path.resolve(raw);
    for (const app of ["web", "client"]) {
        if (!existsSync(path.join(dir, app, "index.html"))) {
            throw new Error(
                `STATIC_DIR is ${dir}, but ${app}/index.html is not in it: it must hold web/ and client/, ` +
                    "the dist folders npm run build makes",
            );
        }
    }
    return dir;
}

export const serverConfig = {
    isProduction,
    port: envNumber("PORT", 3000),
    /** Allowed CORS origin. Unset means same-origin only (dev goes through the Vite proxy). */
    /** The pages of the local network pass the CSRF check (a phone on the Wi-Fi): not in production */
    allowLocalNetwork: envBool("ALLOW_LOCAL_NETWORK", !isProduction),
    clientOrigin: envUrl("CLIENT_ORIGIN", undefined),
    /** Seed a playable dev game: fake players, a starting fleet and lots of resources */
    devSeed: envBool("DEV_SEED", !isProduction),
    tickDuration: envNumber("TICK_DURATION", isProduction ? 60 : 5),
    timeFactor: envNumber("TIME_FACTOR", isProduction ? 1 : 0.01),
    seed: env("GAME_SEED") ?? "skywardabest",
    /** Players the dev game waits for before it starts */
    playersMax: envNumber("PLAYERS_MAX", 5),
    /** Most games hosted at once: past it, creating one is refused */
    gamePool: envNumber("GAME_POOL", 100),
    /** Minutes a player has to choose a start island before they lose their seat; 0 for no limit */
    settleTimeout: envNumber("SETTLE_TIMEOUT", 30),
    /** How the server logs: the logger reads it on its own, it is checked here with the rest */
    log: logEnv(),
    /**
     * The built apps, `web/` and `client/`: the server serves them, and the API under /api. Unset, it serves the
     * API alone at /, behind a proxy that serves the apps and strips /api.
     */
    staticDir: staticDir(),
    /** PostgreSQL (`postgres://…`): the games, saved as they change and restored on start, and the accounts */
    databaseUrl,
    /** A game that changed is saved at most this often, in seconds */
    saveInterval: envNumber("SAVE_INTERVAL", 60),
    /** The accounts that are admins without the role (`npm run admin` gives it) */
    adminAccounts: parseAdminAccounts(env("ADMIN_ACCOUNTS")),
    /** Reverse proxies in front: the client's address is that far back in X-Forwarded-For, for the login rate limit */
    trustProxy: trustedProxies(),
    auth: {
        /** The origin players open the site at: the OAuth redirects, the cookies' Secure flag, the CSRF check */
        publicUrl,
        /** A session not used for this many days is logged out */
        sessionDays: envNumber("SESSION_DAYS", 30),
        /** Log in with a name and no password: for development and the end-to-end tests only */
        devLogin,
        discord: envGroup({ clientId: "DISCORD_CLIENT_ID", clientSecret: "DISCORD_CLIENT_SECRET" }),
        github: envGroup({ clientId: "GITHUB_CLIENT_ID", clientSecret: "GITHUB_CLIENT_SECRET" }),
        google: envGroup({ clientId: "GOOGLE_CLIENT_ID", clientSecret: "GOOGLE_CLIENT_SECRET" }),
        oidc: oidc && { ...oidc, issuer: oidc.issuer.replace(/\/$/, ""), name: env("OIDC_NAME") ?? "OpenID Connect" },
    },
} as const;
