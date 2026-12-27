import type { ResourceObject } from "ts-json-api";
import { z } from "zod";
import type { Race } from "./data.ts";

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
}

/** The meta of `GET /me`: what the player's header shows */
export interface AccountMeta {
    unreadMail: number;
    /** Friend requests and private messages not read: 0 until the social page exists */
    unreadSocial: number;
    /** The credit balance: 0 until credits exist */
    credits: number;
    currentGame: CurrentGame | null;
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
    | { kind: "gameEnded"; params: { gameId: number; rank: number; players: number } }
    | { kind: "newBrowser"; params: { userAgent: string | null } }
    | { kind: "identityLinked"; params: { provider: string } }
    | { kind: "identityUnlinked"; params: { provider: string } };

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
