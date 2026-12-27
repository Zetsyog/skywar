import type { RequestHandler } from "express";
import { StatusCodes } from "http-status-codes";
import type { AdminSource } from "@skywar/common";
import type { Account } from "../../db/accountStore.ts";
import { HttpError } from "../../network.ts";
import { type AuthContext, requireSession } from "../auth/sessions.ts";

/**
 * @returns why the account is an admin: the role the npm script gave it, or ADMIN_ACCOUNTS naming its email (as a
 * provider verified it) or one of its identities; null when it is none. Reads the identities only when the list
 * names any, so it is asked only where it matters (the admin routes, GET /me), not on every request.
 */
export async function adminSource(ctx: AuthContext, account: Account): Promise<AdminSource | null> {
    if (account.isAdmin) return "role";
    const { emails, identities } = ctx.adminAccounts;
    if (account.email !== null && emails.includes(account.email.toLowerCase())) return "config";
    if (identities.length === 0) return null;
    const own = await ctx.accounts.identities(account.id);
    return own.some((i) => identities.includes(`${i.provider}:${i.subject}`)) ? "config" : null;
}

/** Answer 401 without a session, 403 to an account that is no admin (after sessionMiddleware) */
export function requireAdmin(ctx: AuthContext): RequestHandler {
    return async (_req, res, next) => {
        const { account } = requireSession(res);
        if ((await adminSource(ctx, account)) === null) {
            throw new HttpError(StatusCodes.FORBIDDEN, "Not an admin", "This page is for the admins of the instance");
        }
        next();
    };
}
