import type { GamePlayerStore } from "../../db/gamePlayerStore.ts";

/** Most seats kept in memory: past it, the cache starts again empty */
const MAX_SEATS = 10_000;

/**
 * Which player each account is in each game (`game_players`), read once and kept: the game routes ask it on every
 * request. The game browser tells it of every join and leave, and the end-of-game hook of every game cancelled.
 */
export class Seats {
    /** By `game:account`: the player id, or null for an account not in the game */
    private readonly seats = new Map<string, number | null>();

    constructor(private readonly gamePlayers: GamePlayerStore) {}

    /** @returns the account's player in the game, or null when it is not in it */
    async playerOf(gameId: number, accountId: number): Promise<number | null> {
        const key = seatKey(gameId, accountId);
        const known = this.seats.get(key);
        if (known !== undefined) return known;
        const playerId = await this.gamePlayers.playerOf(gameId, accountId);
        this.keep(key, playerId);
        return playerId;
    }

    /** The account joined the game as that player, or left it (null) */
    set(gameId: number, accountId: number, playerId: number | null) {
        this.keep(seatKey(gameId, accountId), playerId);
    }

    /** Forget every seat of the game, e.g. when it is cancelled */
    forgetGame(gameId: number) {
        const prefix = `${gameId.toString()}:`;
        for (const key of [...this.seats.keys()]) if (key.startsWith(prefix)) this.seats.delete(key);
    }

    private keep(key: string, playerId: number | null) {
        if (this.seats.size >= MAX_SEATS) this.seats.clear();
        this.seats.set(key, playerId);
    }
}

function seatKey(gameId: number, accountId: number): string {
    return `${gameId.toString()}:${accountId.toString()}`;
}
