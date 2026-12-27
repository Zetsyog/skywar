import { createHash, randomBytes } from "node:crypto";
import { parseCookie } from "cookie";
import type { CookieOptions, Request, RequestHandler, Response } from "express";
import { StatusCodes } from "http-status-codes";
import type { Account, AccountStore } from "../../db/accountStore.ts";
import type { AdminStore } from "../../db/adminStore.ts";
import type { CreditStore } from "../../db/creditStore.ts";
import type { GamePlayerStore } from "../../db/gamePlayerStore.ts";
import type { MailStore } from "../../db/mailStore.ts";
import type { PlayerStore } from "../../db/playerStore.ts";
import type { PreferenceStore } from "../../db/preferenceStore.ts";
import type { Session, SessionStore } from "../../db/sessionStore.ts";
import { HttpError } from "../../network.ts";
import type { AdminAccounts } from "../admin/adminAccounts.ts";

export const SESSION_COOKIE = "skywar_session";

/** A session is written back (last seen, later expiry) at most this often */
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** What the platform's routes share: auth, accounts, players, results, mail */
export interface AuthContext {
    accounts: AccountStore;
    sessions: SessionStore;
    players: PlayerStore;
    gamePlayers: GamePlayerStore;
    mail: MailStore;
    credits: CreditStore;
    preferences: PreferenceStore;
    /** The admin log and the chat reports */
    admin: AdminStore;
    /** The accounts ADMIN_ACCOUNTS makes admins */
    adminAccounts: AdminAccounts;
    /** The origin players open the site at, `https://…` in production */
    publicUrl: string;
    /** A session not used for this many days is logged out */
    sessionDays: number;
}

/** What sessionMiddleware leaves in res.locals */
export interface SessionLocals {
    account?: Account;
    session?: Session;
}

/** @returns a new random token for a cookie: 256 bits, base64url */
export function newToken(): string {
    return randomBytes(32).toString("base64url");
}

/** @returns what the database keeps of a token: its SHA-256, so a copy of the tables opens no session */
export function hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
}

/** @returns the options of the cookies the server sets: only HTTP sees them, only this site sends them */
export function cookieOptions(publicUrl: string, maxAgeMs: number): CookieOptions {
    return { httpOnly: true, sameSite: "lax", secure: publicUrl.startsWith("https:"), path: "/", maxAge: maxAgeMs };
}

/** @returns the cookie's value in the request, if it has one */
export function readCookie(req: Request, name: string): string | undefined {
    return parseCookie(req.headers.cookie ?? "")[name];
}

function sessionExpiry(ctx: AuthContext): Date {
    return new Date(Date.now() + ctx.sessionDays * DAY_MS);
}

/**
 * Log the browser in to the account: a new session and its cookie. A browser the account has no session in yet,
 * when it has one in others, is told by mail.
 */
export async function openSession(ctx: AuthContext, req: Request, res: Response, accountId: number): Promise<void> {
    const token = newToken();
    const userAgent = req.header("user-agent")?.slice(0, 300) ?? null;
    const others = await ctx.sessions.list(accountId);
    if (others.length > 0 && !others.some((s) => s.userAgent === userAgent)) {
        await ctx.mail.send(accountId, { kind: "newBrowser", params: { userAgent } });
    }
    await ctx.sessions.create(hashToken(token), accountId, sessionExpiry(ctx), userAgent);
    res.cookie(SESSION_COOKIE, token, cookieOptions(ctx.publicUrl, ctx.sessionDays * DAY_MS));
}

/** Log the browser out: its session goes, and its cookie */
export async function closeSession(ctx: AuthContext, req: Request, res: Response): Promise<void> {
    const token = readCookie(req, SESSION_COOKIE);
    if (token !== undefined) await ctx.sessions.revokeToken(hashToken(token));
    res.clearCookie(SESSION_COOKIE, { ...cookieOptions(ctx.publicUrl, 0), maxAge: undefined });
}

/**
 * Find the account of the session cookie, and put it and the session in res.locals (SessionLocals). A cookie
 * whose session is gone (expired, revoked) or whose account is banned is cleared. A session in use is kept for sessionDays more, written back
 * at most once an hour.
 */
export function sessionMiddleware(ctx: AuthContext): RequestHandler {
    return async (req, res, next) => {
        const token = readCookie(req, SESSION_COOKIE);
        if (token !== undefined) {
            const session = await ctx.sessions.byToken(hashToken(token));
            const account = session && (await ctx.accounts.byId(session.accountId));
            if (session && account && !account.ban) {
                Object.assign(res.locals, { account, session } satisfies SessionLocals);
                if (Date.now() - session.lastSeenAt.getTime() >= TOUCH_INTERVAL_MS) {
                    await ctx.sessions.touch(session.id, sessionExpiry(ctx));
                    res.cookie(SESSION_COOKIE, token, cookieOptions(ctx.publicUrl, ctx.sessionDays * DAY_MS));
                }
            } else {
                res.clearCookie(SESSION_COOKIE, { ...cookieOptions(ctx.publicUrl, 0), maxAge: undefined });
            }
        }
        next();
    };
}

/** @returns the session found by sessionMiddleware, if any */
export function sessionOf(res: Response): { account: Account; session: Session } | undefined {
    const { account, session } = res.locals as SessionLocals;
    return account && session && { account, session };
}

/**
 * @returns the account logged in and its session
 * @throws HttpError 401 when the request has none
 */
export function requireSession(res: Response): { account: Account; session: Session } {
    const found = sessionOf(res);
    if (!found) throw new HttpError(StatusCodes.UNAUTHORIZED, "Not logged in", "Log in first");
    return found;
}

/** Answer 401 to a request with no session (after sessionMiddleware) */
export const requireAccount: RequestHandler = (_req, res, next) => {
    requireSession(res);
    next();
};
