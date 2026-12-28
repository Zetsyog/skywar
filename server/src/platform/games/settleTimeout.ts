import { CREATOR_ID } from "@skywar/common";
import type { GameHost, OpenGame } from "../../game/gameHost.ts";
import { getLogger } from "../../logger.ts";
import type { AuthContext } from "../auth/sessions.ts";
import { leaveWaitingGame } from "./departure.ts";
import type { Seats } from "./seats.ts";

const logger = getLogger("games");

export interface SettleTimeoutOptions {
    /** How long a player has to choose a start island after joining, in minutes; 0 for no limit */
    minutes: number;
    /** When the server started, in ms since the epoch: the time it was down does not count */
    serverStart: number;
    /** In ms since the epoch */
    now?: number;
}

/**
 * Take the players who chose no start island in time out of the games waiting for their players, which they keep
 * from starting: their seat is free again, and a mail tells them. A game whose creator did not is cancelled, as no
 * one else can start it. A player with an island is never taken out: being away is normal.
 */
export async function removeUnsettled(
    ctx: AuthContext,
    host: GameHost,
    seats: Seats,
    options: SettleTimeoutOptions,
): Promise<void> {
    const { minutes, serverStart, now = Date.now() } = options;
    const limit = minutes * 60_000;
    if (limit <= 0 || now - serverStart < limit) return;
    for (const { gameId, players } of host.openGames()) {
        if (players.every((p) => p.settled)) continue;
        try {
            const late = (await ctx.gamePlayers.players(gameId)).filter((p) => now - p.joinedAt.getTime() >= limit);
            // The creator first: a cancelled game has no one left to take out
            for (const { playerId, accountId } of late.sort((a, b) => a.playerId - b.playerId)) {
                // Asked again after each wait, right before the order: they may have settled or left meanwhile
                if (!isUnsettled(host.openGames(), gameId, playerId)) continue;
                if (playerId === CREATOR_ID) host.applyOrder(gameId, playerId, { kind: "cancelGame" });
                else await leaveWaitingGame(ctx, host, seats, gameId, accountId, playerId);
                await ctx.mail.send(accountId, { kind: "settleTimeout", params: { gameId, minutes } });
                logger.info("game %d: account %d chose no island in %d min", gameId, accountId, minutes);
            }
        } catch (e) {
            logger.error(
                "game %d: removing its players without an island failed: %s",
                gameId,
                e instanceof Error ? e.stack : e,
            );
        }
    }
}

/** @returns whether the player is in a game still waiting, without a start island */
function isUnsettled(open: OpenGame[], gameId: number, playerId: number): boolean {
    const player = open.find((g) => g.gameId === gameId)?.players.find((p) => p.playerId === playerId);
    return player?.settled === false;
}
