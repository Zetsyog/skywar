import { afterEach, describe, expect, it, vi } from "vitest";
import {
    configuredProviders,
    discordProvider,
    githubProvider,
    googleProvider,
    oidcProvider,
    ProviderError,
} from "../src/platform/auth/providers.ts";

const APP = { clientId: "id", clientSecret: "secret" };
const PUBLIC_URL = "https://site.test";

/** Answer fetch by URL: the token endpoints with a token, the others with what the routes give */
function mockFetch(routes: Record<string, unknown>) {
    const calls: string[] = [];
    vi.stubGlobal("fetch", (input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : input.toString();
        calls.push(url);
        if (url in routes) return Promise.resolve(Response.json(routes[url]));
        if (url.includes("token")) return Promise.resolve(Response.json({ access_token: "tok", token_type: "Bearer" }));
        return Promise.resolve(new Response("not found", { status: 404 }));
    });
    return calls;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("OAuth providers", () => {
    it("Discord: the global name, the email only when verified", async () => {
        const provider = discordProvider(APP, PUBLIC_URL);
        const url = await provider.authorizationUrl("st", "ver");
        expect(url.searchParams.get("redirect_uri")).toBe("https://site.test/api/auth/callback/discord");
        expect(url.searchParams.get("code_challenge_method")).toBe("S256");

        mockFetch({
            "https://discord.com/api/users/@me": {
                id: "42",
                username: "al",
                global_name: "Al",
                email: "a@x",
                verified: false,
            },
        });
        expect(await provider.fetchProfile("code", "ver")).toEqual({
            provider: "discord",
            subject: "42",
            name: "Al",
            email: null,
        });
    });

    it("GitHub: the numeric id, the primary verified email", async () => {
        mockFetch({
            "https://api.github.com/user": { id: 7, login: "octo", name: null },
            "https://api.github.com/user/emails": [
                { email: "old@x", primary: false, verified: true },
                { email: "main@x", primary: true, verified: true },
            ],
        });
        expect(await githubProvider(APP, PUBLIC_URL).fetchProfile("code", "ver")).toEqual({
            provider: "github",
            subject: "7",
            name: "octo",
            email: "main@x",
        });
    });

    it("Google: the userinfo claims", async () => {
        mockFetch({
            "https://openidconnect.googleapis.com/v1/userinfo": {
                sub: "g-1",
                name: "Gina G",
                email: "g@x",
                email_verified: true,
            },
        });
        expect(await googleProvider(APP, PUBLIC_URL).fetchProfile("code", "ver")).toEqual({
            provider: "google",
            subject: "g-1",
            name: "Gina G",
            email: "g@x",
        });
    });

    it("OpenID Connect: the endpoints from the issuer's discovery document, asked once", async () => {
        const calls = mockFetch({
            "https://id.test/realms/x/.well-known/openid-configuration": {
                authorization_endpoint: "https://id.test/auth",
                token_endpoint: "https://id.test/token",
                userinfo_endpoint: "https://id.test/userinfo",
            },
            "https://id.test/userinfo": {
                sub: "o-1",
                preferred_username: "olga",
                email: "o@x",
                email_verified: "true",
            },
        });
        const provider = oidcProvider({ ...APP, issuer: "https://id.test/realms/x", name: "Our SSO" }, PUBLIC_URL);
        expect(provider.label).toBe("Our SSO");
        const url = await provider.authorizationUrl("st", "ver");
        expect(url.origin + url.pathname).toBe("https://id.test/auth");
        expect(url.searchParams.get("code_challenge")).not.toBeNull();
        expect(await provider.fetchProfile("code", "ver")).toEqual({
            provider: "oidc",
            subject: "o-1",
            name: "olga",
            email: "o@x",
        });
        expect(calls.filter((c) => c.includes("openid-configuration"))).toHaveLength(1);
    });

    it("throws ProviderError on a refused code or a document it cannot read", async () => {
        vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ error: "invalid_grant" }, { status: 400 })));
        await expect(discordProvider(APP, PUBLIC_URL).fetchProfile("code", "ver")).rejects.toThrow(ProviderError);
        mockFetch({ "https://discord.com/api/users/@me": { nothing: true } });
        await expect(discordProvider(APP, PUBLIC_URL).fetchProfile("code", "ver")).rejects.toThrow(ProviderError);
    });

    it("offers only the configured ones, in order", () => {
        const providers = configuredProviders(
            { discord: undefined, github: APP, google: APP, oidc: undefined },
            PUBLIC_URL,
        );
        expect(providers.map((p) => p.id)).toEqual(["github", "google"]);
    });
});
