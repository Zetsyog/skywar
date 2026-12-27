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

    /** Forget the game's records, e.g. before they are loaded again (the database keeps them), or the game is deleted */
    forget(gameId: number) {
        this.games.delete(gameId);
    }

    fight(gameId: number, fightId: number): FightRecord | undefined {
        return this.games.get(gameId)?.fights.find((f) => f.id === fightId);
    }
}

/** Where the history is written: the database's game store */
export interface HistoryWriter {
    appendRecords(gameId: number, records: GameRecords): Promise<void>;
}

/**
 * The history in memory, as InMemoryHistory, and written to the database as it comes, in order. The views read
 * memory, so they stay synchronous; `load` fills it at start.
 */
export class PersistentHistory extends InMemoryHistory {
    /** The writes not done yet, one after another */
    private writes: Promise<void> = Promise.resolve();

    constructor(
        private readonly writer: HistoryWriter,
        private readonly onError: (gameId: number, error: unknown) => void,
    ) {
        super();
    }

    override append(gameId: number, records: GameRecords): void {
        super.append(gameId, records);
        if (records.chat.length === 0 && records.fights.length === 0) return;
        this.writes = this.writes.then(() =>
            this.writer.appendRecords(gameId, records).catch((e: unknown) => {
                this.onError(gameId, e);
            }),
        );
    }

    /** Put records read from the database in memory, without writing them again */
    load(gameId: number, records: GameRecords) {
        super.append(gameId, records);
    }

    /** @returns once every write so far is done */
    flush(): Promise<void> {
        return this.writes;
    }
}
