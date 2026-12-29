import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { parseSetCookie } from "cookie";
import type { GameSpeed } from "@skywar/common";
import { createApp } from "../src/app.ts";
import { AccountStore, type ExternalProfile } from "../src/db/accountStore.ts";
import { AdminStore } from "../src/db/adminStore.ts";
import { CreditStore } from "../src/db/creditStore.ts";
import type { Db } from "../src/db/db.ts";
import { GamePlayerStore } from "../src/db/gamePlayerStore.ts";
import { GameStore } from "../src/db/gameStore.ts";
import { MailStore } from "../src/db/mailStore.ts";
import { PlayerStore } from "../src/db/playerStore.ts";
import { PreferenceStore } from "../src/db/preferenceStore.ts";
import { SessionStore } from "../src/db/sessionStore.ts";
import { InProcessGameHost } from "../src/game/gameHost.ts";
import { PersistentHistory } from "../src/game/history.ts";
import { GamePersister } from "../src/persistence.ts";
import { parseAdminAccounts } from "../src/platform/admin/adminAccounts.ts";
import type { AuthOptions } from "../src/platform/auth/authRouter.ts";
import { type OAuthProvider, ProviderError } from "../src/platform/auth/providers.ts";
import type { AuthContext } from "../src/platform/auth/sessions.ts";
import { Seats } from "../src/platform/games/seats.ts";
import { GameLives } from "../src/platform/results/results.ts";
import { testDb } from "./db.ts";
import { createTestConfig } from "./helpers.ts";

export const PUBLIC_URL = "http://site.test";

/**
 * A provider that logs in whoever its codes name, and checks that the callback hands back the verifier it was
 * given with the state
 */
export function fakeProvider(id: string, profiles: Record<string, Omit<ExternalProfile, "provider">>): OAuthProvider {
    const verifiers = new Map<string, string>();
    return {
        id,
        label: `Fake ${id}`,
        authorizationUrl(state, verifier) {
            verifiers.set(state, verifier);
            return Promise.resolve(new URL(`https://${id}.test/authorize?state=${state}`));
        },
        fetchProfile(code, verifier) {
            const profile = profiles[code];
            if (!profile || ![...verifiers.values()].includes(verifier)) {
                return Promise.reject(new ProviderError("code refused"));
            }
            return Promise.resolve({ ...profile, provider: id });
        },
    };
}

export interface AccountsServer {
    base: string;
    db: Db;
    context: AuthContext;
    host: InProcessGameHost;
    /** Saves the host's games: the tests call saveDue themselves */
    persister: GamePersister;
    seats: Seats;
    lives: GameLives;
    close(): Promise<void>;
}

/** The app with accounts behind a real HTTP server, on a database in memory */
export async function startAccountsServer(
    auth: Partial<AuthOptions> = {},
    options: { poolSize?: number; speeds?: readonly GameSpeed[]; adminAccounts?: string; trustProxy?: number } = {},
): Promise<AccountsServer> {
    const db = await testDb();
    const context: AuthContext = {
        accounts: new AccountStore(db),
        sessions: new SessionStore(db),
        players: new PlayerStore(db),
        gamePlayers: new GamePlayerStore(db),
        mail: new MailStore(db),
        credits: new CreditStore(db),
        preferences: new PreferenceStore(db),
        admin: new AdminStore(db),
        adminAccounts: parseAdminAccounts(options.adminAccounts),
        publicUrl: PUBLIC_URL,
        sessionDays: 30,
    };
    const store = new GameStore(db);
    const history = new PersistentHistory(store, (gameId, e) => {
        throw new Error(`game ${gameId.toString()}: history write failed`, { cause: e });
    });
    const host = new InProcessGameHost(createTestConfig(), { poolSize: options.poolSize ?? 1, history });
    // Never started: no timer, the tests save when they want
    const persister = new GamePersister(host, store, history, { saveIntervalMs: 60_000 });
    const seats = new Seats(context.gamePlayers);
    const lives = new GameLives(host, db, context, seats);
    const app = createApp(host, {
        trustProxy: options.trustProxy ?? 0,
        accounts: {
            context,
            db,
            adminGames: {
                list: (page) => store.list(page),
                isSaved: (gameId) => store.isSaved(gameId),
                restore: (gameId) => persister.restoreGame(gameId),
                delete: (gameId) => persister.deleteGame(gameId),
            },
            seats,
            lives,
            ...(options.speeds && { speeds: options.speeds }),
            auth: { providers: [], devLogin: true, loginLimit: 1000, ...auth },
        },
    });
    const server: Server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    return {
        base: `http://127.0.0.1:${(server.address() as AddressInfo).port.toString()}`,
        db,
        context,
        host,
        persister,
        seats,
        lives,
        async close() {
            lives.close();
            await new Promise((resolve) => server.close(resolve));
            await history.flush();
            await db.close();
        },
    };
}

export interface Answer {
    status: number;
    /** Where a redirect goes */
    location: string | null;
    body: { data?: unknown; meta?: unknown; errors?: { title: string; detail: string }[] } | null;
}

/** A browser of the site: it keeps the cookies the server sets, sends them back, and does not follow redirects */
export class Browser {
    readonly cookies = new Map<string, string>();

    constructor(
        private readonly base: string,
        private readonly origin: string | null = PUBLIC_URL,
        private readonly userAgent = "test browser",
    ) {}

    async request(method: string, path: string, body?: unknown): Promise<Answer> {
        const headers: Record<string, string> = { "user-agent": this.userAgent };
        if (this.origin !== null && method !== "GET") headers.origin = this.origin;
        if (body !== undefined) headers["content-type"] = "application/json";
        const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
        if (cookie) headers.cookie = cookie;
        const res = await fetch(this.base + path, {
            method,
            headers,
            redirect: "manual",
            ...(body !== undefined && { body: JSON.stringify(body) }),
        });
        for (const line of res.headers.getSetCookie()) {
            const set = parseSetCookie(line);
            const expired = set.maxAge === 0 || (set.expires !== undefined && set.expires.getTime() <= Date.now());
            if (expired || !set.value) this.cookies.delete(set.name);
            else this.cookies.set(set.name, set.value);
        }
        const text = await res.text();
        return {
            status: res.status,
            location: res.headers.get("location"),
            body: res.headers.get("content-type")?.includes("json") ? (JSON.parse(text) as Answer["body"]) : null,
        };
    }

    get(path: string) {
        return this.request("GET", path);
    }

    post(path: string, body?: unknown) {
        return this.request("POST", path, body ?? {});
    }

    /**
     * Log in with a provider, as far as the page it ends on
     * @param code what the provider hands the callback
     * @returns the callback's answer: a redirect to the page the login ends on
     */
    async oauth(provider: string, code: string, start = `/auth/login/${provider}`): Promise<Answer> {
        const login = await this.get(start);
        if (login.status !== 303 || login.location === null) return login;
        const state = new URL(login.location).searchParams.get("state") ?? "";
        return this.get(`/auth/callback/${provider}?code=${code}&state=${state}`);
    }

    /** Log in with a provider and sign up under that name */
    async signUp(provider: string, code: string, displayName: string): Promise<Answer> {
        await this.oauth(provider, code);
        return this.post("/auth/signup", { displayName });
    }
}
