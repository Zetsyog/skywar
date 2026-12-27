import { Router } from "express";
import { StatusCodes } from "http-status-codes";
import type { ResultsInfo } from "@skywar/common";
import type { GamePlayer } from "../../db/gamePlayerStore.ts";
import { HttpError, pathId, sendOk } from "../../network.ts";
import { type AuthContext, requireAccount, requireSession, sessionMiddleware } from "../auth/sessions.ts";

function resultsResource(gameId: number, players: GamePlayer[]): ResultsInfo {
    const first = players.reduce((a, b) => (a.joinedAt <= b.joinedAt ? a : b));
    const endedAt = players.find((p) => p.endedAt)?.endedAt ?? null;
    return {
        type: "results",
        id: gameId.toString(),
        attributes: {
            createdAt: first.joinedAt.toISOString(),
            endedAt: endedAt?.toISOString() ?? null,
            running: players.some((p) => p.result === null),
            players: players.map((p) => ({
                accountId: p.accountId.toString(),
                displayName: p.displayName,
                race: p.race,
                rank: p.rank,
                result: p.result,
                stats: p.stats,
            })),
        },
    };
}

/** The `/results/:gid` route: how a game ended, for its players only */
export function createResultsRouter(ctx: AuthContext): Router {
    const router = Router();
    router.use(sessionMiddleware(ctx), requireAccount);

    router.get("/:gid", async (req, res) => {
        const { account } = requireSession(res);
        const gameId = pathId(req.params.gid, "Game");
        const players = await ctx.gamePlayers.players(gameId);
        // Someone who did not play it learns nothing, not even that the game exists
        if (!players.some((p) => p.accountId === account.id)) {
            throw new HttpError(StatusCodes.NOT_FOUND, "Game not found", "You did not play a game with this id");
        }
        sendOk(res, resultsResource(gameId, players));
    });

    return router;
}
