import type { ChatMessage } from "@skywar/common";
import type { FightRecord, GameRecords } from "@skywar/engine";

/** Fight histories kept per game in memory: older ones can no longer be opened */
export const MAX_FIGHT_RECORDS = 200;

/**
 * The records of the games that only grow, kept apart from their state (the chat, the fight histories), so the
 * state stays the same size and a snapshot does not rewrite them. They are only ever added to: with persistence,
 * they go to append-only tables.
 */
export interface GameHistory {
    /** Keep the records a game made, oldest first */
    append(gameId: number, records: GameRecords): void;
    /** @returns every chat message of the game, oldest first */
    chat(gameId: number): readonly ChatMessage[];
    /** @returns the fight, or undefined when there is no such fight (or no longer) */
    fight(gameId: number, fightId: number): FightRecord | undefined;
}

/** The history in memory: every chat message, and the last MAX_FIGHT_RECORDS fights of each game */
export class InMemoryHistory implements GameHistory {
    private readonly games = new Map<number, GameRecords>();

    append(gameId: number, records: GameRecords): void {
        if (records.chat.length === 0 && records.fights.length === 0) return;
        let kept = this.games.get(gameId);
        if (!kept) {
            kept = { chat: [], fights: [] };
            this.games.set(gameId, kept);
        }
        kept.chat.push(...records.chat);
        kept.fights.push(...records.fights);
        if (kept.fights.length > MAX_FIGHT_RECORDS) kept.fights.splice(0, kept.fights.length - MAX_FIGHT_RECORDS);
    }

    chat(gameId: number): readonly ChatMessage[] {
        return this.games.get(gameId)?.chat ?? [];
    }

    fight(gameId: number, fightId: number): FightRecord | undefined {
        return this.games.get(gameId)?.fights.find((f) => f.id === fightId);
    }
}
