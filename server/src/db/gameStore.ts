import { type ChatMessage, GameStatus, PAGE_SIZE } from "@skywar/common";
import { type FightRecord, type Game, type GameRecords, STATE_VERSION } from "@skywar/engine";
import type { GameSnapshot } from "../game/gameHost.ts";
import { MAX_FIGHT_RECORDS } from "../game/history.ts";
import { getLogger } from "../logger.ts";
import type { Db } from "./db.ts";
import { type Page, pageOffset, toPage } from "./pages.ts";

const logger = getLogger("db");

/** A game saved in the database, as the admin page lists it */
export interface SavedGame {
    id: number;
    status: GameStatus;
    devGame: boolean;
    tick: number;
    createdAt: Date;
    savedAt: Date;
}

/** The snapshot of the game cannot be read: none, or written with another STATE_VERSION */
export class SnapshotUnreadableError extends Error {}

interface SnapshotRow {
    id: number;
    dev_game: boolean;
    state_version: number;
    state: Game;
    created_at: Date;
}

function toSnapshot(row: SnapshotRow): GameSnapshot {
    return { state: row.state, devGame: row.dev_game, createdAt: row.created_at.getTime() };
}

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
        const rows = await this.db.query<SnapshotRow>(
            "SELECT id, dev_game, state_version, state, created_at FROM games WHERE status <> $1 ORDER BY id",
            [GameStatus.END],
        );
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
            snapshots.push(toSnapshot(row));
        }
        return snapshots;
    }

    /**
     * @returns the game's last snapshot
     * @throws SnapshotUnreadableError when there is none, or this server cannot read it
     */
    async load(gameId: number): Promise<GameSnapshot> {
        const [row] = await this.db.query<SnapshotRow>(
            "SELECT id, dev_game, state_version, state, created_at FROM games WHERE id = $1",
            [gameId],
        );
        if (!row) throw new SnapshotUnreadableError(`game ${gameId.toString()} was never saved`);
        if (row.state_version !== STATE_VERSION) {
            throw new SnapshotUnreadableError(
                `game ${gameId.toString()} was saved with state version ${row.state_version.toString()}, not ${STATE_VERSION.toString()}`,
            );
        }
        return toSnapshot(row);
    }

    /** @returns whether the game was ever saved */
    async isSaved(gameId: number): Promise<boolean> {
        return (await this.db.query("SELECT 1 FROM games WHERE id = $1", [gameId])).length > 0;
    }

    /** @returns a page of the games saved, the newest first */
    async list(page: number): Promise<Page<SavedGame>> {
        const [count] = await this.db.query<{ n: number }>("SELECT count(*)::integer AS n FROM games");
        const rows = await this.db.query<{
            id: number;
            status: GameStatus;
            dev_game: boolean;
            tick: number;
            created_at: Date;
            saved_at: Date;
        }>("SELECT id, status, dev_game, tick, created_at, saved_at FROM games ORDER BY id DESC LIMIT $1 OFFSET $2", [
            PAGE_SIZE,
            pageOffset(page),
        ]);
        return toPage(
            rows.map((r) => ({
                id: r.id,
                status: r.status,
                devGame: r.dev_game,
                tick: r.tick,
                createdAt: r.created_at,
                savedAt: r.saved_at,
            })),
            page,
            count?.n ?? 0,
        );
    }

    /**
     * Forget the game: its snapshot, chat, fights and players, in one transaction
     * @returns the accounts that were in it
     */
    async delete(gameId: number): Promise<number[]> {
        return this.db.transaction(async (tx) => {
            const players = await tx.query<{ account_id: number }>(
                "DELETE FROM game_players WHERE game_id = $1 RETURNING account_id",
                [gameId],
            );
            await tx.query("DELETE FROM chat_messages WHERE game_id = $1", [gameId]);
            await tx.query("DELETE FROM fights WHERE game_id = $1", [gameId]);
            await tx.query("DELETE FROM games WHERE id = $1", [gameId]);
            return players.map((r) => r.account_id);
        });
    }

    /**
     * Forget the chat messages and fights from these ids on: a game restored from its snapshot gives them again,
     * to what it does next
     */
    async dropRecordsFrom(gameId: number, chatId: number, fightId: number): Promise<void> {
        await this.db.transaction(async (tx) => {
            await tx.query("DELETE FROM chat_messages WHERE game_id = $1 AND id >= $2", [gameId, chatId]);
            await tx.query("DELETE FROM fights WHERE game_id = $1 AND id >= $2", [gameId, fightId]);
        });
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
