import { StatusCodes } from "http-status-codes";
import { AlreadyReportedError } from "../../db/adminStore.ts";
import type { ChatReport } from "../../game/gameRouter.ts";
import { getLogger } from "../../logger.ts";
import { HttpError } from "../../network.ts";
import type { AuthContext } from "../auth/sessions.ts";

const logger = getLogger("admin");

/**
 * Keep a chat message a player reports, for the admins: the game router checked that the player reads it and did
 * not write it, and gathered the messages around it
 * @throws HttpError 409 when the player reported it already
 */
export async function reportChat(ctx: AuthContext, report: ChatReport): Promise<void> {
    const reportedId = (await ctx.gamePlayers.accountsOf(report.gameId)).get(report.senderId) ?? null;
    let id;
    try {
        id = await ctx.admin.report({
            gameId: report.gameId,
            messageId: report.messageId,
            reporterId: report.accountId,
            reportedId,
            reason: report.reason,
            context: report.context,
        });
    } catch (e) {
        if (e instanceof AlreadyReportedError) throw new HttpError(StatusCodes.CONFLICT, "Already reported", e.message);
        throw e;
    }
    logger.info(
        "account %d reports message %d of game %d (report %d)",
        report.accountId,
        report.messageId,
        report.gameId,
        id,
    );
}
