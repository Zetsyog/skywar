import { CREATOR_ID, GameStatus, PlayerStatus } from "@skywar/common";
import type { GameHost } from "../../game/gameHost.ts";
import { getLogger } from "../../logger.ts";
import type { AuthContext } from "../auth/sessions.ts";
import type { Seats } from "./seats.ts";

const logger = getLogger("games");

/**
 * The account leaves a game before it starts, as if it had never joined: out of the game, and of `game_players`
 * @throws GameRuleError when the rules refuse (the game started, the player is its creator)
 */
export async function leaveWaitingGame(
    ctx: AuthContext,
    host: GameHost,
    seats: Seats,
    gameId: number,
    accountId: number,
    playerId: number,
): Promise<void> {
    host.applyOrder(gameId, playerId, { kind: "leaveGame" });
    await ctx.gamePlayers.leave(gameId, accountId);
    seats.set(gameId, accountId, null);
    logger.info("account %d leaves game %d", accountId, gameId);
}

/** How an account was taken out of its game */
export type Departure = "gaveUp" | "left" | "cancelled";

/**
 * Take the account out of the game it is in, as when it is banned: it gives up a running game, leaves a waiting
 * one, and cancels the waiting game it created
 * @param written waits for what a cancel brings to be written (GameLives)
 * @returns how it left, or null when it is in no game this host runs, or no longer plays its game
 */
export async function takeOutOfGame(
    ctx: AuthContext,
    host: GameHost,
    seats: Seats,
    accountId: number,
    written: (gameId: number) => Promise<void> = () => Promise.resolve(),
): Promise<Departure | null> {
    const current = await ctx.gamePlayers.current(accountId);
    if (!current || !host.has(current.id)) return null;
    const gameId = current.id;
    const playerId = await seats.playerOf(gameId, accountId);
    if (playerId === null) return null;
    switch (host.status(gameId)) {
        case GameStatus.PLAY: {
            const player = host
                .view(gameId, playerId, { kind: "game" })
                .attributes.players.find((p) => p.id === playerId);
            if (player?.status !== PlayerStatus.ALIVE) return null;
            host.applyOrder(gameId, playerId, { kind: "giveUp" });
            return "gaveUp";
        }
        case GameStatus.WAIT:
            if (playerId === CREATOR_ID) {
                host.applyOrder(gameId, playerId, { kind: "cancelGame" });
                await written(gameId);
                return "cancelled";
            }
            await leaveWaitingGame(ctx, host, seats, gameId, accountId, playerId);
            return "left";
        case GameStatus.INSTALL:
        case GameStatus.END:
            return null;
    }
}
