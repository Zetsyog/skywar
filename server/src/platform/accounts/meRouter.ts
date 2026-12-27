import { Router } from "express";
import { StatusCodes } from "http-status-codes";
import { RenameRequestSchema } from "@skywar/common";
import { DisplayNameTakenError } from "../../db/accountStore.ts";
import { getLogger } from "../../logger.ts";
import { HttpError, parseBody, sendEmptyOk, sendOk } from "../../network.ts";
import { type AuthContext, requireAccount, requireSession, sessionMiddleware } from "../auth/sessions.ts";
import { accountResource, identityResource, sessionResource } from "./resources.ts";

const logger = getLogger("accounts");

/**
 * The `/me` routes: the account logged in, its identities and its sessions. Every route needs a session.
 */
export function createMeRouter(ctx: AuthContext): Router {
    const router = Router();
    router.use(sessionMiddleware(ctx), requireAccount);

    router.get("/", (_req, res) => {
        sendOk(res, accountResource(requireSession(res).account));
    });

    // change the display name
    router.patch("/", async (req, res) => {
        const { account } = requireSession(res);
        const { displayName } = parseBody(RenameRequestSchema, req.body);
        let renamed;
        try {
            renamed = await ctx.accounts.rename(account.id, displayName);
        } catch (e) {
            if (e instanceof DisplayNameTakenError) throw new HttpError(StatusCodes.CONFLICT, "Name taken", e.message);
            throw e;
        }
        if (!renamed) throw new Error(`account ${account.id.toString()} vanished while renamed`);
        logger.info("account %d renamed from %s to %s", account.id, account.displayName, renamed.displayName);
        sendOk(res, accountResource(renamed));
    });

    router.get("/identities", async (_req, res) => {
        const identities = await ctx.accounts.identities(requireSession(res).account.id);
        sendOk(res, identities.map(identityResource));
    });

    // stop an identity logging in to the account; the last one stays
    router.delete("/identities/:provider/:subject", async (req, res) => {
        const { account } = requireSession(res);
        const result = await ctx.accounts.unlink(account.id, req.params.provider, req.params.subject);
        if (result === "missing") {
            throw new HttpError(StatusCodes.NOT_FOUND, "Identity not found", "The account has no such identity");
        }
        if (result === "last") {
            throw new HttpError(
                StatusCodes.CONFLICT,
                "Last identity",
                "The account could no longer log in: link another one first",
            );
        }
        sendEmptyOk(res);
    });

    router.get("/sessions", async (_req, res) => {
        const { account, session } = requireSession(res);
        const sessions = await ctx.sessions.list(account.id);
        sendOk(
            res,
            sessions.map((s) => sessionResource(s, session.id)),
        );
    });

    // log out every other browser
    router.delete("/sessions", async (_req, res) => {
        const { account, session } = requireSession(res);
        await ctx.sessions.revokeOthers(account.id, session.id);
        sendEmptyOk(res);
    });

    // log out one browser, maybe this one
    router.delete("/sessions/:id", async (req, res) => {
        const { account } = requireSession(res);
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || !(await ctx.sessions.revoke(account.id, id))) {
            throw new HttpError(StatusCodes.NOT_FOUND, "Session not found", "The account has no such session");
        }
        sendEmptyOk(res);
    });

    return router;
}
