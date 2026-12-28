import type { ResourceObject } from "ts-json-api";
import { z } from "zod";
import { Race } from "./data.ts";

/** The rows of a page of a list (players, games, mail) */
export const PAGE_SIZE = 20;

/** Shortest search of a player by name */
export const MIN_PLAYER_SEARCH = 2;

/** The meta of a paged list: where the page is among the others */
export interface PageMeta {
    /** From 1 */
    page: number;
    /** At least 1, even when the list is empty */
    pages: number;
    total: number;
}

/** `?page=`: from 1; anything else is the first page */
export const PageQuerySchema = z.coerce.number().int().min(1).catch(1);

/** `GET /players?q=`: the start of a display name, case ignored */
export const PlayerSearchSchema = z.string().trim().min(MIN_PLAYER_SEARCH).max(20);

/** How a player's game ended for them */
export type GameResult = "won" | "lost" | "gaveUp";

/** What a player had at the end of a game */
export interface PlayerStats {
    /** Townhalls destroyed */
    frags: number;
    power: number;
    /** Islands owned at the end */
    islands: number;
}

/** The game an account is in, until it ends for them */
export interface CurrentGame {
    id: number;
    /** Waiting for its players, or running */
    status: "waiting" | "playing";
    /** The account made the game: before it starts, it may start it early or cancel it, but not leave it */
    creator: boolean;
}

/** The meta of `GET /me`: what the player's header shows */
export interface AccountMeta {
    unreadMail: number;
    /** Friend requests and private messages not read: 0 until the social page exists */
    unreadSocial: number;
    /** The credit balance: 0 until credits exist */
    credits: number;
    currentGame: CurrentGame | null;
    /** The account may open the admin page */
    isAdmin: boolean;
}

/** The games of a player, as their profile counts them */
export interface GameCounts {
    played: number;
    won: number;
    lost: number;
    gaveUp: number;
}

/** `GET /players`: a player found by name */
export interface PlayerSummaryInfo extends ResourceObject {
    type: "players";
    id: string;
    attributes: {
        displayName: string;
        /** ISO 8601 */
        memberSince: string;
    };
}

/** `GET /players/:id`: a player's profile */
export interface ProfileInfo extends ResourceObject {
    type: "players";
    id: string;
    attributes: {
        displayName: string;
        memberSince: string;
        games: GameCounts;
    };
}

/** `GET /me/games`: a game of the player's own history */
export interface HistoryGameInfo extends ResourceObject {
    type: "history-games";
    /** The game's id */
    id: string;
    attributes: {
        joinedAt: string;
        /** null while the game goes on */
        endedAt: string | null;
        race: Race;
        players: number;
        rank: number | null;
        result: GameResult | null;
    };
}

/** A player of a game, on its results page */
export interface ResultPlayer {
    accountId: string;
    displayName: string;
    race: Race;
    /** null while the game goes on */
    rank: number | null;
    result: GameResult | null;
    stats: PlayerStats | null;
}

/** `GET /results/:gid`: the end of a game, for its players */
export interface ResultsInfo extends ResourceObject {
    type: "results";
    id: string;
    attributes: {
        /** When the first player joined */
        createdAt: string;
        endedAt: string | null;
        /** The game goes on: no rank yet */
        running: boolean;
        /** By rank once it ended, else as they joined */
        players: ResultPlayer[];
    };
}

/** The kinds of mail the instance writes, each with its parameters */
export type MailContent =
    | { kind: "gameJoined"; params: { gameId: number; name: string; players: number; max: number } }
    | { kind: "gameStarted"; params: { gameId: number } }
    | { kind: "gameCancelled"; params: { gameId: number } }
    /** The account chose no start island in time: it lost its seat (its game is cancelled if it created it) */
    | { kind: "settleTimeout"; params: { gameId: number; minutes: number } }
    | { kind: "gameDefeated"; params: { gameId: number } }
    | { kind: "gameEnded"; params: { gameId: number; rank: number; players: number } }
    | { kind: "newBrowser"; params: { userAgent: string | null } }
    | { kind: "identityLinked"; params: { provider: string } }
    | { kind: "identityUnlinked"; params: { provider: string } }
    /** An admin ended the game: it counts as played to its end, or as cancelled if it had not started */
    | { kind: "gameStopped"; params: { gameId: number } }
    /** An admin deleted the game the account was in */
    | { kind: "gameDeleted"; params: { gameId: number } }
    | { kind: "renamedByAdmin"; params: { from: string; to: string } }
    | { kind: "adminWarning"; params: { text: string } }
    | { kind: "banLifted"; params: Record<string, never> };

export type MailKind = MailContent["kind"];

/** `GET /mail`: a message of the instance to the account */
export interface MailInfo extends ResourceObject {
    type: "mail";
    id: string;
    attributes: MailContent & {
        createdAt: string;
        readAt: string | null;
    };
}

/** Most players a game may have, and fewest */
export const GAME_PLAYERS_MIN = 2;
export const GAME_PLAYERS_MAX = 8;

/** The sizes of map a game may be created with */
export const MAP_SIZES = ["small", "medium", "large"] as const;
export type MapSize = (typeof MAP_SIZES)[number];

/** The speeds a game may be created with: the length of its ticks. Ultra fast is for debugging, outside production. */
export const GAME_SPEEDS = ["normal", "fast", "ultrafast"] as const;
export type GameSpeed = (typeof GAME_SPEEDS)[number];

/** What the creator of a game chooses: the server turns it into the game's config */
export const GameSettingsSchema = z.object({
    players: z.number().int().min(GAME_PLAYERS_MIN).max(GAME_PLAYERS_MAX),
    map: z.enum(MAP_SIZES),
    speed: z.enum(GAME_SPEEDS),
});
export type GameSettings = z.infer<typeof GameSettingsSchema>;

/** `POST /games/:gid/join`: the race the account plays */
export const JoinGameRequestSchema = z.object({ race: z.enum(Race) });
export type JoinGameRequest = z.infer<typeof JoinGameRequestSchema>;

/** `POST /games`: the settings of the new game, and the race its creator plays */
export const CreateGameRequestSchema = GameSettingsSchema.extend(JoinGameRequestSchema.shape);
export type CreateGameRequest = z.infer<typeof CreateGameRequestSchema>;

/** A player of a game waiting for its players */
export interface OpenGamePlayer {
    name: string;
    race: Race;
    /** Has taken a start island */
    settled: boolean;
}

/** `GET /games`: the document's meta */
export interface OpenGamesMeta {
    /** The speeds a game may be created with on this server */
    speeds: GameSpeed[];
    /** Minutes a player has to choose a start island before they lose their seat; 0 for no limit */
    settleMinutes: number;
}

/** `GET /games`: a game waiting for its players */
export interface OpenGameInfo extends ResourceObject {
    type: "open-games";
    /** The game's id */
    id: string;
    attributes: {
        /** The creator first, then as they joined */
        players: OpenGamePlayer[];
        playersMax: number;
        islands: number;
        /** The length of a tick of the game, in seconds */
        tickSeconds: number;
        /** When the game was created, ISO 8601 */
        createdAt: string;
    };
}
