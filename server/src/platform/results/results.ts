import { type GameResult, PlayerStatus } from "@skywar/common";
import type { Db } from "../../db/db.ts";
import type { GamePlayerStore, PlayerEnd } from "../../db/gamePlayerStore.ts";
import type { MailStore } from "../../db/mailStore.ts";
import type { EndedPlayer, GameEnd } from "../../game/gameHost.ts";
import { getLogger } from "../../logger.ts";

const logger = getLogger("results");

/** @returns how the game ended for the player of that rank (from 1) */
function resultOf(player: EndedPlayer, rank: number): GameResult {
    if (player.status === PlayerStatus.ABANDON) return "gaveUp";
    return rank === 1 && player.status === PlayerStatus.ALIVE ? "won" : "lost";
}

/**
 * The end-of-game hook: write each account's rank, result and statistics, and tell it by mail, in one transaction.
 * Players that are no account (the fake players of a dev game) are skipped.
 */
export async function recordGameEnd(
    db: Db,
    stores: { gamePlayers: GamePlayerStore; mail: MailStore },
    end: GameEnd,
): Promise<void> {
    const ends: PlayerEnd[] = end.players.map((player, i) => ({
        playerId: player.playerId,
        rank: i + 1,
        result: resultOf(player, i + 1),
        stats: { frags: player.frags, power: player.power, islands: player.islands },
    }));
    const written = await db.transaction(async (tx) => {
        const accounts = await stores.gamePlayers.recordEnd(tx, end.gameId, ends);
        for (const { accountId, end: playerEnd } of accounts) {
            await stores.mail.send(
                accountId,
                { kind: "gameEnded", params: { gameId: end.gameId, rank: playerEnd.rank, players: ends.length } },
                tx,
            );
        }
        return accounts.length;
    });
    logger.info("game %d ended: results written for %d account(s)", end.gameId, written);
}
