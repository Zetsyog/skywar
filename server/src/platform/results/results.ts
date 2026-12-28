import { type GameResult, PlayerStatus } from "@skywar/common";
import type { Db } from "../../db/db.ts";
import type { GamePlayerStore, PlayerEnd } from "../../db/gamePlayerStore.ts";
import type { MailStore } from "../../db/mailStore.ts";
import type { EndedPlayer, GameEnd, GameHost, LifeEvent } from "../../game/gameHost.ts";
import { getLogger } from "../../logger.ts";
import type { Seats } from "../games/seats.ts";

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

/**
 * The other steps of a game's life, told to its accounts by mail: it started, a player was defeated or gave up,
 * which frees their account to join another game, its creator cancelled it. A cancelled game leaves no trace in its players' history: they are out of it, free to join another.
 * Its end is recordGameEnd's.
 * @param forgetGame told of each game cancelled, once its players are out of it
 */
export async function recordLifeEvent(
    db: Db,
    stores: { gamePlayers: GamePlayerStore; mail: MailStore },
    event: Exclude<LifeEvent, { kind: "ended" }>,
    forgetGame: (gameId: number) => void = () => undefined,
): Promise<void> {
    const { gameId } = event;
    switch (event.kind) {
        case "started":
            for (const accountId of (await stores.gamePlayers.accountsOf(gameId)).values()) {
                await stores.mail.send(accountId, { kind: "gameStarted", params: { gameId } });
            }
            break;
        case "gaveUp":
            await stores.gamePlayers.markOut(gameId, event.playerId);
            break;
        case "defeated": {
            await stores.gamePlayers.markOut(gameId, event.playerId);
            const accountId = (await stores.gamePlayers.accountsOf(gameId)).get(event.playerId);
            if (accountId !== undefined)
                await stores.mail.send(accountId, { kind: "gameDefeated", params: { gameId } });
            break;
        }
        case "cancelled": {
            const accounts = await db.transaction(async (tx) => {
                const cancelled = await stores.gamePlayers.cancel(tx, gameId);
                for (const accountId of cancelled) {
                    await stores.mail.send(accountId, { kind: "gameCancelled", params: { gameId } }, tx);
                }
                return cancelled;
            });
            forgetGame(gameId);
            logger.info("game %d cancelled: %d account(s) out of it", gameId, accounts.length);
            break;
        }
    }
}

/**
 * Writes the life of the host's games for their accounts (recordGameEnd, recordLifeEvent), as the host tells it; a
 * failure is logged, the game goes on. A route that changes a game can wait for what its change brings to be written,
 * so that the next page shows it.
 */
export class GameLives {
    /** What is being written for each game, in order */
    private readonly writing = new Map<number, Promise<void>>();
    private readonly stop: () => void;

    constructor(
        host: GameHost,
        private readonly db: Db,
        private readonly stores: { gamePlayers: GamePlayerStore; mail: MailStore },
        private readonly seats: Seats,
    ) {
        this.stop = host.onLifeEvent((event) => {
            this.chain(event.gameId, () => this.write(event));
        });
    }

    /** @returns once what the game's life brought so far is written */
    async written(gameId: number): Promise<void> {
        await this.writing.get(gameId);
    }

    /** Stop listening to the host */
    close() {
        this.stop();
    }

    private write(event: LifeEvent): Promise<void> {
        if (event.kind === "ended") return recordGameEnd(this.db, this.stores, event.end);
        return recordLifeEvent(this.db, this.stores, event, (gameId) => {
            this.seats.forgetGame(gameId);
        });
    }

    /** Write after what is being written for the game; a failure is logged and does not stop the next */
    private chain(gameId: number, write: () => Promise<void>) {
        const next = (this.writing.get(gameId) ?? Promise.resolve())
            .then(write)
            .catch((e: unknown) => {
                logger.error("game %d: writing its life failed: %s", gameId, e instanceof Error ? e.stack : e);
            })
            .finally(() => {
                if (this.writing.get(gameId) === next) this.writing.delete(gameId);
            });
        this.writing.set(gameId, next);
    }
}
