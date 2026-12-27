import { type ChatMessage, GameStatus } from "@skywar/common";
import { type FightRecord, type Game, type GameRecords, STATE_VERSION } from "@skywar/engine";
import type { GameSnapshot } from "../game/gameHost.ts";
import { MAX_FIGHT_RECORDS } from "../game/history.ts";
import { getLogger } from "../logger.ts";
import type { Db } from "./db.ts";

const logger = getLogger("db");

/** The games, their chat and their fights in the database */
export class GameStore {
    constructor(private readonly db: Db) {}

    /** Write the game's snapshot in place of the one before */
    async save(snapshot: GameSnapshot): Promise<void> {
        const { state } = snapshot;
        await this.db.query(
            `INSERT INTO games (id, seed, status, dev_game, state_version, tick, state, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, to_timestamp($8 / 1000.0))
             ON CONFLICT (id) DO UPDATE SET
                 status = excluded.status, dev_game = excluded.dev_game, state_version = excluded.state_version,
                 tick = excluded.tick, state = excluded.state, saved_at = now()`,
            [
                state.id,
                state.seed,
                state.status,
                snapshot.devGame,
                STATE_VERSION,
                state.currentTime,
                JSON.stringify(state),
                snapshot.createdAt,
            ],
        );
    }

    /**
     * @returns the snapshots of the games not over, by id. A game saved with another STATE_VERSION is left out, and
     * logged: this server cannot read it.
     */
    async loadRunning(): Promise<GameSnapshot[]> {
        const rows = await this.db.query<{
            id: number;
            dev_game: boolean;
            state_version: number;
            state: Game;
            created_at: Date;
        }>("SELECT id, dev_game, state_version, state, created_at FROM games WHERE status <> $1 ORDER BY id", [
            GameStatus.END,
        ]);
        const snapshots: GameSnapshot[] = [];
        for (const row of rows) {
            if (row.state_version !== STATE_VERSION) {
                logger.warn(
                    "game %d was saved with state version %d, not %d: left out",
                    row.id,
                    row.state_version,
                    STATE_VERSION,
                );
                continue;
            }
            snapshots.push({ state: row.state, devGame: row.dev_game, createdAt: row.created_at.getTime() });
        }
        return snapshots;
    }

    /** @returns the id after every game's, so new games do not take a saved one's */
    async nextGameId(): Promise<number> {
        const [row] = await this.db.query<{ next: number }>(
            "SELECT COALESCE(MAX(id) + 1, 0)::integer AS next FROM games",
        );
        return row?.next ?? 0;
    }

    /** Add the records a game made to its chat and fights */
    async appendRecords(gameId: number, records: GameRecords): Promise<void> {
        if (records.chat.length === 0 && records.fights.length === 0) return;
        await this.db.transaction(async (tx) => {
            for (const m of records.chat) {
                await tx.query(
                    `INSERT INTO chat_messages (game_id, id, from_player, channel, text, sent_at)
                     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
                    [gameId, m.id, m.from, m.channel, m.text, m.time],
                );
            }
            for (const f of records.fights) {
                await tx.query(
                    "INSERT INTO fights (game_id, id, tick, record) VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT DO NOTHING",
                    [gameId, f.id, f.tick, JSON.stringify(f)],
                );
            }
        });
    }

    /** @returns every chat message of the game and its last MAX_FIGHT_RECORDS fights, oldest first */
    async loadRecords(gameId: number): Promise<GameRecords> {
        const chat = await this.db.query<{
            id: number;
            from_player: number;
            channel: number;
            text: string;
            sent_at: string | number;
        }>("SELECT id, from_player, channel, text, sent_at FROM chat_messages WHERE game_id = $1 ORDER BY id", [
            gameId,
        ]);
        const fights = await this.db.query<{ record: FightRecord }>(
            "SELECT record FROM (SELECT id, record FROM fights WHERE game_id = $1 ORDER BY id DESC LIMIT $2) f ORDER BY id",
            [gameId, MAX_FIGHT_RECORDS],
        );
        return {
            chat: chat.map((r): ChatMessage => ({
                id: r.id,
                from: r.from_player,
                channel: r.channel,
                text: r.text,
                // bigint comes back as a string
                time: Number(r.sent_at),
            })),
            fights: fights.map((r) => r.record),
        };
    }
}
