import { generateCodeVerifier, generateState } from "arctic";
import { type Request, type RequestHandler, type Response, Router } from "express";
import { rateLimit } from "express-rate-limit";
import { StatusCodes } from "http-status-codes";
import { z } from "zod";
import {
    DevLoginRequestSchema,
    DisplayNameSchema,
    type LoginOptionsInfo,
    safeReturnPath,
    SignupRequestSchema,
    type SignupInfo,
} from "@skywar/common";
import { type Account, type Ban, DisplayNameTakenError, IdentityTakenError } from "../../db/accountStore.ts";
import { getLogger } from "../../logger.ts";
import { HttpError, parseBody, sendEmptyOk, sendError, sendOk } from "../../network.ts";
import { accountResource } from "../accounts/resources.ts";
import { type OAuthProvider, ProviderError } from "./providers.ts";
import {
    type AuthContext,
    closeSession,
    cookieOptions,
    hashToken,
    newToken,
    openSession,
    readCookie,
    sessionMiddleware,
    sessionOf,
} from "./sessions.ts";

const logger = getLogger("auth");

/** Where a login keeps its state and PKCE verifier while the browser is at the provider */
const OAUTH_COOKIE = "skywar_oauth";
const OAUTH_MAX_AGE_MS = 10 * 60 * 1000;

/** Where an OAuth login of a new identity waits for the display name of its account */
const SIGNUP_COOKIE = "skywar_signup";
const SIGNUP_MAX_AGE_MS = 30 * 60 * 1000;

/** The dev login's identities */
const DEV_PROVIDER = "dev";

const OAuthCookieSchema = z.object({
    provider: z.string(),
    state: z.string(),
    verifier: z.string(),
    returnTo: z.string(),
    /** Link the identity to this account instead of logging in */
    linkTo: z.number().optional(),
});

type OAuthCookie = z.infer<typeof OAuthCookieSchema>;

/** @returns the query of the login page that tells a banned account why, and until when (none: for good) */
function bannedQuery(ban: Ban): string {
    const query = new URLSearchParams({ error: "banned", reason: ban.reason });
    if (ban.until) query.set("until", ban.until.toISOString());
    return query.toString();
}

export interface AuthOptions {
    /** The OAuth providers the instance configured */
    providers: readonly OAuthProvider[];
    /** Log in with a name and no password: never in production */
    devLogin: boolean;
    /** Called at each dev login, before its session opens: in dev, it gives the account made-up data */
    onDevLogin?: (account: Account) => Promise<void>;
    /** Logins and signups an address may start in 5 minutes. 20 by default. */
    loginLimit?: number;
}

/**
 * The `/auth` routes: the OAuth login and its callback, the signup of a new account, the dev login, logout. The
 * pages they send the browser to are the website's: `/login?error=…`, `/welcome`, `/settings`.
 */
export function createAuthRouter(ctx: AuthContext, options: AuthOptions): Router {
    const router = Router();
    const providers = new Map(options.providers.map((p) => [p.id, p]));

    const limited: RequestHandler = rateLimit({
        windowMs: 5 * 60 * 1000,
        limit: options.loginLimit ?? 20,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        handler: (req, res) => {
            sendError(res, StatusCodes.TOO_MANY_REQUESTS, "Too many logins", "Try again in a few minutes", req.url);
        },
    });

    function providerOf(req: Request): OAuthProvider {
        const id: unknown = req.params.provider;
        const provider = typeof id === "string" ? providers.get(id) : undefined;
        if (!provider) {
            throw new HttpError(StatusCodes.NOT_FOUND, "Unknown provider", "This instance offers no such login");
        }
        return provider;
    }

    function clearCookie(res: Response, name: string) {
        res.clearCookie(name, { ...cookieOptions(ctx.publicUrl, 0), maxAge: undefined });
    }

    /** Send the browser to the provider, keeping what the callback checks */
    async function startLogin(res: Response, provider: OAuthProvider, returnTo: string, linkTo?: number) {
        const state = generateState();
        const verifier = generateCodeVerifier();
        const url = await provider.authorizationUrl(state, verifier);
        const cookie: OAuthCookie = { provider: provider.id, state, verifier, returnTo, linkTo };
        res.cookie(OAUTH_COOKIE, JSON.stringify(cookie), cookieOptions(ctx.publicUrl, OAUTH_MAX_AGE_MS));
        res.redirect(StatusCodes.SEE_OTHER, url.toString());
    }

    function readOAuthCookie(req: Request): OAuthCookie | undefined {
        const raw = readCookie(req, OAUTH_COOKIE);
        if (raw === undefined) return undefined;
        try {
            const parsed = OAuthCookieSchema.safeParse(JSON.parse(raw));
            return parsed.success ? parsed.data : undefined;
        } catch {
            return undefined;
        }
    }

    router.use(sessionMiddleware(ctx));

    // how one may log in here
    router.get("/providers", (_req, res) => {
        const info: LoginOptionsInfo = {
            type: "login-options",
            id: "login-options",
            attributes: {
                providers: options.providers.map((p) => ({ id: p.id, label: p.label })),
                devLogin: options.devLogin,
            },
        };
        sendOk(res, info);
    });

    // log in with a provider
    router.get("/login/:provider", limited, async (req, res) => {
        await startLogin(res, providerOf(req), safeReturnPath(req.query.return));
    });

    // link another provider's account to the account logged in
    router.get("/link/:provider", limited, async (req, res) => {
        const provider = providerOf(req);
        const current = sessionOf(res);
        if (!current) {
            res.redirect(StatusCodes.SEE_OTHER, "/login?return=/settings");
            return;
        }
        await startLogin(res, provider, "/settings", current.account.id);
    });

    // the provider sends the browser back here
    router.get("/callback/:provider", limited, async (req, res) => {
        const provider = providerOf(req);
        const saved = readOAuthCookie(req);
        clearCookie(res, OAUTH_COOKIE);
        const failPage = saved?.linkTo === undefined ? "/login" : "/settings";
        const fail = (error: string) => {
            res.redirect(StatusCodes.SEE_OTHER, `${failPage}?error=${error}`);
        };
        if (typeof req.query.error === "string") {
            fail("cancelled");
            return;
        }
        const { code, state } = req.query;
        if (saved?.provider !== provider.id || typeof code !== "string" || state !== saved.state) {
            fail("state");
            return;
        }

        let profile;
        try {
            profile = await provider.fetchProfile(code, saved.verifier);
        } catch (e) {
            if (!(e instanceof ProviderError)) throw e;
            logger.warn("%s login failed: %s", provider.id, e.message);
            fail("provider");
            return;
        }

        if (saved.linkTo !== undefined) {
            const current = sessionOf(res);
            if (current?.account.id !== saved.linkTo) {
                fail("state");
                return;
            }
            try {
                if (await ctx.accounts.link(current.account.id, profile)) {
                    await ctx.mail.send(current.account.id, {
                        kind: "identityLinked",
                        params: { provider: provider.id },
                    });
                }
            } catch (e) {
                if (!(e instanceof IdentityTakenError)) throw e;
                fail("taken");
                return;
            }
            logger.info("account %d linked a %s identity", current.account.id, provider.id);
            res.redirect(StatusCodes.SEE_OTHER, `/settings?linked=${provider.id}`);
            return;
        }

        const account = await ctx.accounts.byIdentity(profile.provider, profile.subject);
        if (account?.ban) {
            res.redirect(StatusCodes.SEE_OTHER, `/login?${bannedQuery(account.ban)}`);
            return;
        }
        if (account) {
            await ctx.accounts.refreshIdentity(profile);
            await openSession(ctx, req, res, account.id);
            res.redirect(StatusCodes.SEE_OTHER, saved.returnTo);
            return;
        }

        // A new identity: its account needs a name first
        const token = newToken();
        await ctx.accounts.createSignup(hashToken(token), profile, new Date(Date.now() + SIGNUP_MAX_AGE_MS));
        res.cookie(SIGNUP_COOKIE, token, cookieOptions(ctx.publicUrl, SIGNUP_MAX_AGE_MS));
        res.redirect(StatusCodes.SEE_OTHER, `/welcome?return=${encodeURIComponent(saved.returnTo)}`);
    });

    async function pendingSignup(req: Request) {
        const token = readCookie(req, SIGNUP_COOKIE);
        const signup = token === undefined ? undefined : await ctx.accounts.signup(hashToken(token));
        if (token === undefined || !signup) {
            throw new HttpError(StatusCodes.NOT_FOUND, "No signup", "Log in again: this signup expired");
        }
        return { token, signup };
    }

    // the signup waiting for a name
    router.get("/signup", async (req, res) => {
        const { signup } = await pendingSignup(req);
        const name = DisplayNameSchema.safeParse(signup.name);
        const suggestedName = name.success && !(await ctx.accounts.isNameTaken(name.data)) ? name.data : "";
        const info: SignupInfo = {
            type: "signups",
            id: "signup",
            attributes: { provider: signup.provider, suggestedName },
        };
        sendOk(res, info);
    });

    // create the account of the signup
    router.post("/signup", limited, async (req, res) => {
        const { displayName } = parseBody(SignupRequestSchema, req.body);
        const { token } = await pendingSignup(req);
        let account: Account | undefined;
        try {
            account = await ctx.accounts.completeSignup(hashToken(token), displayName);
        } catch (e) {
            if (e instanceof DisplayNameTakenError) throw new HttpError(StatusCodes.CONFLICT, "Name taken", e.message);
            if (e instanceof IdentityTakenError) {
                throw new HttpError(StatusCodes.CONFLICT, "Already signed up", "Log in again: this account exists");
            }
            throw e;
        }
        if (!account) throw new HttpError(StatusCodes.NOT_FOUND, "No signup", "Log in again: this signup expired");
        clearCookie(res, SIGNUP_COOKIE);
        await openSession(ctx, req, res, account.id);
        logger.info("account %d (%s) created", account.id, account.displayName);
        sendOk(res, accountResource(account));
    });

    // the dev login: the account of that name, created if needed
    router.post("/dev", limited, async (req, res) => {
        if (!options.devLogin) {
            throw new HttpError(StatusCodes.NOT_FOUND, "No dev login", "This instance has no dev login");
        }
        const { name } = parseBody(DevLoginRequestSchema, req.body);
        const profile = { provider: DEV_PROVIDER, subject: name.toLowerCase(), name, email: null };
        let account = await ctx.accounts.byIdentity(profile.provider, profile.subject);
        if (!account) {
            try {
                account = await ctx.accounts.create(name, profile);
            } catch (e) {
                if (e instanceof DisplayNameTakenError) {
                    throw new HttpError(StatusCodes.CONFLICT, "Name taken", e.message);
                }
                throw e;
            }
        }
        if (account.ban) {
            const until = account.ban.until?.toISOString() ?? "for good";
            throw new HttpError(StatusCodes.FORBIDDEN, "Banned", `Banned until ${until}: ${account.ban.reason}`);
        }
        await options.onDevLogin?.(account);
        await openSession(ctx, req, res, account.id);
        sendOk(res, accountResource(account));
    });

    router.post("/logout", async (req, res) => {
        await closeSession(ctx, req, res);
        sendEmptyOk(res);
    });

    return router;
}
