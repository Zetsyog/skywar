import { CodeChallengeMethod, Discord, GitHub, Google, OAuth2Client } from "arctic";
import { z, type ZodType } from "zod";
import type { OAuthAppConfig, OidcAppConfig } from "../../config.ts";
import type { ExternalProfile } from "../../db/accountStore.ts";

/**
 * A provider an account logs in with: the authorization-code flow, with PKCE where the provider takes it. Its
 * callback is `${publicUrl}/api/auth/callback/${id}`.
 */
export interface OAuthProvider {
    /** `discord`, `github`, `google` or `oidc`: the identities' provider */
    readonly id: string;
    /** What the login button says */
    readonly label: string;
    /** @returns where to send the browser to log in */
    authorizationUrl(state: string, codeVerifier: string): Promise<URL>;
    /**
     * Trade the code the callback got for who logged in
     * @throws ProviderError when the provider refuses, or answers what it should not
     */
    fetchProfile(code: string, codeVerifier: string): Promise<ExternalProfile>;
}

/** The provider refused the login or gave a profile we cannot read */
export class ProviderError extends Error {}

/** @returns the redirect URI registered at the provider for its OAuth app */
export function callbackUrl(publicUrl: string, providerId: string): string {
    return `${publicUrl}/api/auth/callback/${providerId}`;
}

/**
 * GET a JSON document with the access token
 * @throws ProviderError when the answer is not 2xx or not of the schema
 */
async function getJson<T>(url: string, accessToken: string, schema: ZodType<T>, headers: Record<string, string> = {}) {
    let res: Response;
    try {
        res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}`, ...headers } });
    } catch (e) {
        throw new ProviderError(`${url} cannot be reached: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!res.ok) throw new ProviderError(`${url} answered ${res.status.toString()}`);
    const parsed = schema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw new ProviderError(`${url} answered an unexpected document: ${parsed.error.message}`);
    return parsed.data;
}

/** Turn arctic's errors (refused code, network) into ProviderError */
async function exchange<T>(fn: () => Promise<T>): Promise<T> {
    try {
        return await fn();
    } catch (e) {
        throw new ProviderError(`the code was refused: ${e instanceof Error ? e.message : String(e)}`);
    }
}

const DiscordUserSchema = z.object({
    id: z.string(),
    username: z.string(),
    global_name: z.string().nullish(),
    email: z.string().nullish(),
    verified: z.boolean().nullish(),
});

export function discordProvider(app: OAuthAppConfig, publicUrl: string): OAuthProvider {
    const client = new Discord(app.clientId, app.clientSecret, callbackUrl(publicUrl, "discord"));
    return {
        id: "discord",
        label: "Discord",
        authorizationUrl: (state, verifier) =>
            Promise.resolve(client.createAuthorizationURL(state, verifier, ["identify", "email"])),
        async fetchProfile(code, verifier) {
            const tokens = await exchange(() => client.validateAuthorizationCode(code, verifier));
            const user = await getJson("https://discord.com/api/users/@me", tokens.accessToken(), DiscordUserSchema);
            return {
                provider: "discord",
                subject: user.id,
                name: user.global_name ?? user.username,
                email: user.verified ? (user.email ?? null) : null,
            };
        },
    };
}

const GITHUB_HEADERS = { Accept: "application/vnd.github+json", "User-Agent": "OpenSkyWar" };

const GitHubUserSchema = z.object({ id: z.number(), login: z.string(), name: z.string().nullish() });

const GitHubEmailsSchema = z.array(z.object({ email: z.string(), primary: z.boolean(), verified: z.boolean() }));

/** GitHub's OAuth apps take no PKCE: the verifier is kept but not sent */
export function githubProvider(app: OAuthAppConfig, publicUrl: string): OAuthProvider {
    const client = new GitHub(app.clientId, app.clientSecret, callbackUrl(publicUrl, "github"));
    return {
        id: "github",
        label: "GitHub",
        authorizationUrl: (state) => Promise.resolve(client.createAuthorizationURL(state, ["read:user", "user:email"])),
        async fetchProfile(code) {
            const tokens = await exchange(() => client.validateAuthorizationCode(code));
            const token = tokens.accessToken();
            const user = await getJson("https://api.github.com/user", token, GitHubUserSchema, GITHUB_HEADERS);
            const emails = await getJson(
                "https://api.github.com/user/emails",
                token,
                GitHubEmailsSchema,
                GITHUB_HEADERS,
            );
            const primary = emails.find((e) => e.primary && e.verified);
            return {
                provider: "github",
                subject: user.id.toString(),
                name: user.name ?? user.login,
                email: primary?.email ?? null,
            };
        },
    };
}

/** The standard claims of an OpenID Connect userinfo endpoint that we read */
const UserInfoSchema = z.object({
    sub: z.string(),
    name: z.string().nullish(),
    preferred_username: z.string().nullish(),
    nickname: z.string().nullish(),
    email: z.string().nullish(),
    email_verified: z.union([z.boolean(), z.literal("true"), z.literal("false")]).nullish(),
});

function userInfoProfile(provider: string, info: z.infer<typeof UserInfoSchema>): ExternalProfile {
    const verified = info.email_verified === true || info.email_verified === "true";
    return {
        provider,
        subject: info.sub,
        name: info.preferred_username ?? info.nickname ?? info.name ?? "",
        email: verified ? (info.email ?? null) : null,
    };
}

const OIDC_SCOPES = ["openid", "profile", "email"];

export function googleProvider(app: OAuthAppConfig, publicUrl: string): OAuthProvider {
    const client = new Google(app.clientId, app.clientSecret, callbackUrl(publicUrl, "google"));
    return {
        id: "google",
        label: "Google",
        authorizationUrl: (state, verifier) =>
            Promise.resolve(client.createAuthorizationURL(state, verifier, OIDC_SCOPES)),
        async fetchProfile(code, verifier) {
            const tokens = await exchange(() => client.validateAuthorizationCode(code, verifier));
            const info = await getJson(
                "https://openidconnect.googleapis.com/v1/userinfo",
                tokens.accessToken(),
                UserInfoSchema,
            );
            // Google's preferred name is the full name: there is no username
            return { ...userInfoProfile("google", info), name: info.name ?? "" };
        },
    };
}

const DiscoverySchema = z.object({
    authorization_endpoint: z.string(),
    token_endpoint: z.string(),
    userinfo_endpoint: z.string(),
});

/**
 * Any OpenID Connect provider (Keycloak, Authentik, …), found from its issuer's discovery document. The profile
 * comes from the userinfo endpoint, asked with the access token over TLS, so no ID token signature is checked.
 */
export function oidcProvider(app: OidcAppConfig, publicUrl: string): OAuthProvider {
    const client = new OAuth2Client(app.clientId, app.clientSecret, callbackUrl(publicUrl, "oidc"));
    let discovery: Promise<z.infer<typeof DiscoverySchema>> | undefined;
    const endpoints = () => {
        discovery ??= (async () => {
            const url = `${app.issuer}/.well-known/openid-configuration`;
            const res = await fetch(url).catch((e: unknown) => {
                throw new ProviderError(`${url} cannot be reached: ${e instanceof Error ? e.message : String(e)}`);
            });
            const parsed = DiscoverySchema.safeParse(res.ok ? await res.json().catch(() => null) : null);
            if (!parsed.success) throw new ProviderError(`${url} is not an OpenID Connect discovery document`);
            return parsed.data;
        })().catch((e: unknown) => {
            // Ask again next time: the provider may only have been down
            discovery = undefined;
            throw e;
        });
        return discovery;
    };
    return {
        id: "oidc",
        label: app.name,
        async authorizationUrl(state, verifier) {
            const discovered = await endpoints();
            return client.createAuthorizationURLWithPKCE(
                discovered.authorization_endpoint,
                state,
                CodeChallengeMethod.S256,
                verifier,
                OIDC_SCOPES,
            );
        },
        async fetchProfile(code, verifier) {
            const discovered = await endpoints();
            const tokens = await exchange(() =>
                client.validateAuthorizationCode(discovered.token_endpoint, code, verifier),
            );
            const info = await getJson(discovered.userinfo_endpoint, tokens.accessToken(), UserInfoSchema);
            return userInfoProfile("oidc", info);
        },
    };
}

/** @returns the providers the configuration switches on, in the order of the login page */
export function configuredProviders(
    auth: {
        discord: OAuthAppConfig | undefined;
        github: OAuthAppConfig | undefined;
        google: OAuthAppConfig | undefined;
        oidc: OidcAppConfig | undefined;
    },
    publicUrl: string,
): OAuthProvider[] {
    return [
        auth.discord && discordProvider(auth.discord, publicUrl),
        auth.github && githubProvider(auth.github, publicUrl),
        auth.google && googleProvider(auth.google, publicUrl),
        auth.oidc && oidcProvider(auth.oidc, publicUrl),
    ].filter((p) => p !== undefined);
}
