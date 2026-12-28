import { Router } from "express";
import { StatusCodes } from "http-status-codes";
import { type MailContent, type MailInfo, PageQuerySchema } from "@skywar/common";
import type { Mail } from "../../db/mailStore.ts";
import { HttpError, pathId, sendEmptyOk, sendOk, sendPage } from "../../network.ts";
import { type AuthContext, requireAccount, requireSession, sessionMiddleware } from "../auth/sessions.ts";

function mailResource(mail: Mail): MailInfo {
    const content = { kind: mail.kind, params: mail.params } as MailContent;
    return {
        type: "mail",
        id: mail.id.toString(),
        attributes: { ...content, createdAt: mail.createdAt.toISOString(), readAt: mail.readAt?.toISOString() ?? null },
    };
}

const notFound = () => new HttpError(StatusCodes.NOT_FOUND, "Mail not found", "You have no mail with this id");

/** The `/mail` routes: the messages of the instance to the account logged in */
export function createMailRouter(ctx: AuthContext): Router {
    const router = Router();
    router.use(sessionMiddleware(ctx), requireAccount);

    router.get("/", async (req, res) => {
        const { account } = requireSession(res);
        const page = await ctx.mail.list(account.id, PageQuerySchema.parse(req.query.page));
        sendPage(res, page.rows.map(mailResource), page.meta);
    });

    router.patch("/", async (_req, res) => {
        await ctx.mail.markAllRead(requireSession(res).account.id);
        sendEmptyOk(res);
    });

    router.delete("/", async (_req, res) => {
        await ctx.mail.deleteAll(requireSession(res).account.id);
        sendEmptyOk(res);
    });

    router.get("/:id", async (req, res) => {
        const mail = await ctx.mail.get(requireSession(res).account.id, pathId(req.params.id, "Mail"));
        if (!mail) throw notFound();
        sendOk(res, mailResource(mail));
    });

    // mark it read: the only change a mail takes
    router.patch("/:id", async (req, res) => {
        const mail = await ctx.mail.markRead(requireSession(res).account.id, pathId(req.params.id, "Mail"));
        if (!mail) throw notFound();
        sendOk(res, mailResource(mail));
    });

    router.delete("/:id", async (req, res) => {
        if (!(await ctx.mail.delete(requireSession(res).account.id, pathId(req.params.id, "Mail")))) throw notFound();
        sendEmptyOk(res);
    });

    return router;
}
