import type { ResourceObject } from "ts-json-api";
import { z } from "zod";
import { MAX_PLAYER_NAME } from "./requests.ts";
import type { AccountMeta } from "./site.ts";

/** Shortest display name */
export const MIN_DISPLAY_NAME = 3;

/**
 * The name an account shows, in the games too, so it fits a player name (MAX_PLAYER_NAME). Letters of any
 * script, digits, spaces, `_` and `-`; unique on the instance, whatever the case.
 */
export const DisplayNameSchema = z
    .string()
    .trim()
    .min(MIN_DISPLAY_NAME)
    .max(MAX_PLAYER_NAME)
    .regex(/^[\p{L}\p{N}_\- ]+$/u, "Only letters, digits, spaces, _ and -")
    .regex(/^\S(.*\S)?$/u)
    .refine((name) => !name.includes("  "), "No two spaces in a row");

/**
 * Body of POST /auth/signup: the display name of the account an OAuth login creates
 */
export const SignupRequestSchema = z.object({ displayName: DisplayNameSchema });

export type SignupRequest = z.infer<typeof SignupRequestSchema>;

/**
 * Body of PATCH /me
 */
export const RenameRequestSchema = z.object({ displayName: DisplayNameSchema });

export type RenameRequest = z.infer<typeof RenameRequestSchema>;

/**
 * Body of POST /auth/dev: the dev login, which logs in as (or creates) the account of that name
 */
export const DevLoginRequestSchema = z.object({ name: DisplayNameSchema });

export type DevLoginRequest = z.infer<typeof DevLoginRequestSchema>;

/**
 * @returns the path to go back to after a login, if it is one of the site's: a path, not `//host` (another site
 * to the browser), else the home page
 */
export function safeReturnPath(raw: unknown): string {
    if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
    return raw;
}

/** An OAuth provider an instance offers */
export interface ProviderInfo {
    /** `discord`, `github`, `google` or `oidc` */
    id: string;
    /** What the login button says: "Discord", or the instance's name for its OpenID Connect provider */
    label: string;
}

/** GET /auth/providers: how one may log in on this instance */
export interface LoginOptionsInfo extends ResourceObject {
    type: "login-options";
    id: "login-options";
    attributes: {
        providers: ProviderInfo[];
        /** The dev login (a name, no password) is on: never in production */
        devLogin: boolean;
    };
}

/** GET /me: the account logged in; only GET /me gives the meta, the other routes that answer an account do not */
export interface AccountInfo extends ResourceObject {
    type: "accounts";
    id: string;
    meta?: AccountMeta;
    attributes: {
        displayName: string;
        /** As a provider verified it, if one did */
        email: string | null;
        /** ISO 8601 */
        createdAt: string;
    };
}

/** GET /me/identities: a provider's account linked to the account */
export interface IdentityInfo extends ResourceObject {
    type: "identities";
    /** `provider:subject` */
    id: string;
    attributes: {
        provider: string;
        /** The provider's id of the user */
        subject: string;
        /** The user's name at the provider, when it logged in last */
        name: string;
        email: string | null;
        createdAt: string;
    };
}

/** GET /me/sessions: a browser logged in to the account */
export interface SessionInfo extends ResourceObject {
    type: "sessions";
    id: string;
    attributes: {
        createdAt: string;
        lastSeenAt: string;
        expiresAt: string;
        userAgent: string | null;
        /** The session of the request */
        current: boolean;
    };
}

/** GET /auth/signup: an OAuth login waiting for the display name of its new account */
export interface SignupInfo extends ResourceObject {
    type: "signups";
    id: "signup";
    attributes: {
        provider: string;
        /** The name the provider gave, as a display name if it is one, else empty */
        suggestedName: string;
    };
}
