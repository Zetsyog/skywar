import {
    CREATOR_ID,
    type CurrentGame,
    type GameResult,
    GameStatus,
    PAGE_SIZE,
    type PlayerStats,
    type Race,
} from "@skywar/common";
import { type Db, isUniqueViolation, type Queryable } from "./db.ts";
import { type Page, pageOffset, toPage } from "./pages.ts";

/** A game of an account's history */
export interface HistoryGame {
    gameId: number;
    joinedAt: Date;
    endedAt: Date | null;
    race: Race;
    /** The players of the game */
    players: number;
    rank: number | null;
    result: GameResult | null;
}

/** A player of a game and how it ended for them */
export interface GamePlayer {
    accountId: number;
    displayName: string;
    playerId: number;
    race: Race;
    joinedAt: Date;
    rank: number | null;
    result: GameResult | null;
    stats: PlayerStats | null;
    endedAt: Date | null;
}

/** How a game ended for one of its players, as the end-of-game hook writes it */
export interface PlayerEnd {
    playerId: number;
    rank: number;
    result: GameResult;
    stats: PlayerStats;
}

/** The account is already in a game it still plays */
export class AlreadyInGameError extends Error {
    constructor(accountId: number) {
        super(`Account ${accountId.toString()} is already in a game`);
    }
}

interface GamePlayerRow {
    account_id: number;
    display_name: string;
    player_id: number;
    race: Race;
    joined_at: Date;
    rank: number | null;
    result: GameResult | null;
    stats: PlayerStats | null;
    ended_at: Date | null;
}

/** The accounts in the games (`game_players`): who plays which game, and how it ended for them */
export class GamePlayerStore {
    constructor(private readonly db: Db) {}

    /**
     * The account plays the game as that player
     * @throws AlreadyInGameError when it is in a game it still plays: one game at a time
     */
    async join(gameId: number, accountId: number, playerId: number, race: Race, tx?: Queryable): Promise<void> {
        try {
            await (tx ?? this.db).query(
                "INSERT INTO game_players (game_id, account_id, player_id, race) VALUES ($1, $2, $3, $4)",
                [gameId, accountId, playerId, race],
            );
        } catch (e) {
            if (isUniqueViolation(e, "game_players_current")) throw new AlreadyInGameError(accountId);
            throw e;
        }
    }

    /** @returns the game the account plays, until it ends or the account is out of it (defeated, gave up) */
    async current(accountId: number): Promise<CurrentGame | null> {
        const [row] = await this.db.query<{ game_id: number; player_id: number; status: number | null }>(
            `SELECT gp.game_id, gp.player_id, g.status FROM game_players gp LEFT JOIN games g ON g.id = gp.game_id
             WHERE gp.account_id = $1 AND gp.result IS NULL AND gp.left_at IS NULL`,
            [accountId],
        );
        if (!row) return null;
        return {
            id: row.game_id,
            status: row.status === GameStatus.PLAY ? "playing" : "waiting",
            creator: row.player_id === CREATOR_ID,
        };
    }

    /** @returns the account's player in the game, or null when it is not in it */
    async playerOf(gameId: number, accountId: number): Promise<number | null> {
        const [row] = await this.db.query<{ player_id: number }>(
            "SELECT player_id FROM game_players WHERE game_id = $1 AND account_id = $2",
            [gameId, accountId],
        );
        return row?.player_id ?? null;
    }

    /** @returns the accounts in the game, by their player id */
    async accountsOf(gameId: number, tx?: Queryable): Promise<Map<number, number>> {
        const rows = await (tx ?? this.db).query<{ player_id: number; account_id: number }>(
            "SELECT player_id, account_id FROM game_players WHERE game_id = $1 ORDER BY player_id",
            [gameId],
        );
        return new Map(rows.map((r) => [r.player_id, r.account_id]));
    }

    /** The account leaves a game before it starts, as if it had never joined @returns whether it was in it */
    async leave(gameId: number, accountId: number): Promise<boolean> {
        const rows = await this.db.query(
            "DELETE FROM game_players WHERE game_id = $1 AND account_id = $2 AND result IS NULL RETURNING account_id",
            [gameId, accountId],
        );
        return rows.length > 0;
    }

    /** The player is out of a game that goes on: free to join another, its result still comes at the end */
    async markOut(gameId: number, playerId: number): Promise<void> {
        await this.db.query(
            "UPDATE game_players SET left_at = now() WHERE game_id = $1 AND player_id = $2 AND left_at IS NULL",
            [gameId, playerId],
        );
    }

    /**
     * A game cancelled before it started leaves no trace in its players' history
     * @returns the accounts that were in it
     */
    async cancel(tx: Queryable, gameId: number): Promise<number[]> {
        const rows = await tx.query<{ account_id: number }>(
            "DELETE FROM game_players WHERE game_id = $1 RETURNING account_id",
            [gameId],
        );
        return rows.map((r) => r.account_id);
    }

    /** @returns how many games the account joined, cancelled ones left out (they leave no row) */
    async count(accountId: number): Promise<number> {
        const [row] = await this.db.query<{ n: number }>(
            "SELECT count(*)::integer AS n FROM game_players WHERE account_id = $1",
            [accountId],
        );
        return row?.n ?? 0;
    }

    /** @returns the account's games, the last joined first */
    async history(accountId: number, page: number): Promise<Page<HistoryGame>> {
        const rows = await this.db.query<{
            game_id: number;
            joined_at: Date;
            ended_at: Date | null;
            race: Race;
            players: string;
            rank: number | null;
            result: GameResult | null;
        }>(
            `SELECT gp.game_id, gp.joined_at, gp.ended_at, gp.race, gp.rank, gp.result,
                    (SELECT count(*) FROM game_players o WHERE o.game_id = gp.game_id) AS players
             FROM game_players gp WHERE gp.account_id = $1
             ORDER BY gp.joined_at DESC, gp.game_id DESC LIMIT $2 OFFSET $3`,
            [accountId, PAGE_SIZE, pageOffset(page)],
        );
        const [count] = await this.db.query<{ n: string }>(
            "SELECT count(*) AS n FROM game_players WHERE account_id = $1",
            [accountId],
        );
        return toPage(
            rows.map((r) => ({
                gameId: r.game_id,
                joinedAt: r.joined_at,
                endedAt: r.ended_at,
                race: r.race,
                players: Number(r.players),
                rank: r.rank,
                result: r.result,
            })),
            page,
            Number(count?.n ?? 0),
        );
    }

    /** @returns the players of the game, by rank once it ended, else as they joined; none for an unknown game */
    async players(gameId: number): Promise<GamePlayer[]> {
        const rows = await this.db.query<GamePlayerRow>(
            `SELECT gp.account_id, a.display_name, gp.player_id, gp.race, gp.joined_at, gp.rank, gp.result, gp.stats,
                    gp.ended_at
             FROM game_players gp JOIN accounts a ON a.id = gp.account_id
             WHERE gp.game_id = $1 ORDER BY gp.rank NULLS LAST, gp.joined_at, gp.player_id`,
            [gameId],
        );
        return rows.map((r) => ({
            accountId: r.account_id,
            displayName: r.display_name,
            playerId: r.player_id,
            race: r.race,
            joinedAt: r.joined_at,
            rank: r.rank,
            result: r.result,
            stats: r.stats,
            endedAt: r.ended_at,
        }));
    }

    /**
     * Write how the game ended for each of its players that is an account
     * @returns the accounts it was written for, with their end
     */
    async recordEnd(
        tx: Queryable,
        gameId: number,
        ends: readonly PlayerEnd[],
    ): Promise<{ accountId: number; end: PlayerEnd }[]> {
        const written: { accountId: number; end: PlayerEnd }[] = [];
        for (const end of ends) {
            const [row] = await tx.query<{ account_id: number }>(
                `UPDATE game_players SET rank = $3, result = $4, stats = $5, ended_at = now()
                 WHERE game_id = $1 AND player_id = $2 AND result IS NULL RETURNING account_id`,
                [gameId, end.playerId, end.rank, end.result, JSON.stringify(end.stats)],
            );
            if (row) written.push({ accountId: row.account_id, end });
        }
        return written;
    }
}
