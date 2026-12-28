import { randomBytes } from "node:crypto";
import { Router, type Response } from "express";
import { StatusCodes } from "http-status-codes";
import {
    CreateGameRequestSchema,
    CREATOR_ID,
    GAME_SPEEDS,
    type GameSpeed,
    JoinGameRequestSchema,
    type OpenGameInfo,
    type OpenGamesMeta,
    type Race,
} from "@skywar/common";
import type { Account } from "../../db/accountStore.ts";
import { AlreadyInGameError } from "../../db/gamePlayerStore.ts";
import type { GameHost, OpenGame } from "../../game/gameHost.ts";
import { getLogger } from "../../logger.ts";
import { HttpError, parseBody, pathId, sendEmptyOk, sendOk, sendPage } from "../../network.ts";
import { type AuthContext, requireAccount, requireSession, sessionMiddleware } from "../auth/sessions.ts";
import { leaveWaitingGame } from "./departure.ts";
import type { Seats } from "./seats.ts";
import { settingsConfig } from "./settings.ts";

const logger = getLogger("games");

export interface GamesRouterOptions {
    host: GameHost;
    seats: Seats;
    /** The speeds a game may be created with; all of them by default (ultra fast is left out in production) */
    speeds?: readonly GameSpeed[];
    /** Minutes a player has to choose a start island; 0, the default, for no limit */
    settleMinutes?: number;
    /** What writes the games' lives: a start or a cancel answers once it is written, for the next page to show it */
    lives?: { written(gameId: number): Promise<void> };
}

function openGameResource(game: OpenGame): OpenGameInfo {
    return {
        type: "open-games",
        id: game.gameId.toString(),
        attributes: {
            players: game.players.map((p) => ({ name: p.name, race: p.race, settled: p.settled })),
            playersMax: game.playersMax,
            islands: game.islands,
            tickSeconds: game.tickDuration,
            createdAt: new Date(game.createdAt).toISOString(),
        },
    };
}

const alreadyInGame = () =>
    new HttpError(StatusCodes.CONFLICT, "Already in a game", "An account plays one game at a time");

/**
 * The `/games` routes, the game browser: the games waiting for their players, and joining, creating, starting,
 * cancelling and leaving one. Every route needs a session. The dev games are not the browser's.
 */
export function createGamesRouter(ctx: AuthContext, options: GamesRouterOptions): Router {
    const { host, seats, speeds = GAME_SPEEDS, settleMinutes = 0 } = options;
    const router = Router();
    router.use(sessionMiddleware(ctx), requireAccount);

    /** @returns the game of the path: one that the browser knows */
    function gameOf(raw: string | undefined): number {
        const gameId = pathId(raw, "Game");
        if (!host.has(gameId) || host.isDevGame(gameId)) {
            throw new HttpError(StatusCodes.NOT_FOUND, "Game not found", "No game has this id");
        }
        return gameId;
    }

    /** @returns the account's player in the game @throws HttpError 403 when it is not in it */
    async function playerOf(gameId: number, account: Account): Promise<number> {
        const playerId = await seats.playerOf(gameId, account.id);
        if (playerId === null) throw new HttpError(StatusCodes.FORBIDDEN, "Not in this game", "Join the game first");
        return playerId;
    }

    /**
     * Seat the account in `game_players` as the player it joined the game as, and tell the players already in it
     * by mail. Should that fail, the player is out of the game again.
     * @throws HttpError 409 when the account joined another game meanwhile
     */
    async function seat(gameId: number, account: Account, playerId: number, race: Race): Promise<void> {
        try {
            await ctx.gamePlayers.join(gameId, account.id, playerId, race);
        } catch (e) {
            host.applyOrder(gameId, playerId, { kind: playerId === CREATOR_ID ? "cancelGame" : "leaveGame" });
            if (e instanceof AlreadyInGameError) throw alreadyInGame();
            throw e;
        }
        seats.set(gameId, account.id, playerId);
        logger.info("account %d joins game %d as player %d", account.id, gameId, playerId);
        const game = host.openGames().find((g) => g.gameId === gameId);
        if (!game) return;
        const params = { gameId, name: account.displayName, players: game.players.length, max: game.playersMax };
        for (const [other, accountId] of await ctx.gamePlayers.accountsOf(gameId)) {
            if (other !== playerId) await ctx.mail.send(accountId, { kind: "gameJoined", params });
        }
    }

    /** @returns the player the account joins the game as @throws GameRuleError when the rules refuse */
    function enter(gameId: number, account: Account, race: Race): number {
        return host.applyOrder(gameId, null, { kind: "join", name: account.displayName, race }).playerId;
    }

    function sendGame(res: Response, gameId: number) {
        sendOk(res, { type: "games", id: gameId.toString() });
    }

    // the games waiting for their players
    router.get("/", (_req, res) => {
        const meta: OpenGamesMeta = { speeds: [...speeds], settleMinutes };
        sendPage(res, host.openGames().map(openGameResource), meta);
    });

    // create a game, and join it
    router.post("/", async (req, res) => {
        const { account } = requireSession(res);
        const { race, ...settings } = parseBody(CreateGameRequestSchema, req.body);
        if (!speeds.includes(settings.speed)) {
            throw new HttpError(StatusCodes.BAD_REQUEST, "Invalid settings", "This server offers no such speed");
        }
        if (await ctx.gamePlayers.current(account.id)) throw alreadyInGame();
        let gameId;
        try {
            gameId = host.create(randomBytes(8).toString("hex"), { config: settingsConfig(settings) });
        } catch (e) {
            if (e instanceof Error && e.message === "Game pool is full") {
                throw new HttpError(StatusCodes.SERVICE_UNAVAILABLE, "Too many games", "Try again later");
            }
            throw e;
        }
        let playerId;
        try {
            playerId = enter(gameId, account, race);
        } catch (e) {
            // Nothing awaited since the game was made, so it was not saved either: it goes as it came
            host.remove(gameId);
            throw e;
        }
        logger.info("account %d creates game %d: %o", account.id, gameId, settings);
        await seat(gameId, account, playerId, race);
        sendGame(res, gameId);
    });

    router.post("/:gid/join", async (req, res) => {
        const { account } = requireSession(res);
        const gameId = gameOf(req.params.gid);
        const { race } = parseBody(JoinGameRequestSchema, req.body);
        if (await ctx.gamePlayers.current(account.id)) throw alreadyInGame();
        await seat(gameId, account, enter(gameId, account, race), race);
        sendGame(res, gameId);
    });

    // the creator starts the game with the players it has
    router.post("/:gid/start", async (req, res) => {
        const gameId = gameOf(req.params.gid);
        host.applyOrder(gameId, await playerOf(gameId, requireSession(res).account), { kind: "startEarly" });
        await options.lives?.written(gameId);
        sendEmptyOk(res);
    });

    // the creator cancels the game: the end-of-game hook takes its players out
    router.post("/:gid/cancel", async (req, res) => {
        const gameId = gameOf(req.params.gid);
        host.applyOrder(gameId, await playerOf(gameId, requireSession(res).account), { kind: "cancelGame" });
        await options.lives?.written(gameId);
        sendEmptyOk(res);
    });

    // a player leaves the game before it starts
    router.post("/:gid/leave", async (req, res) => {
        const { account } = requireSession(res);
        const gameId = gameOf(req.params.gid);
        await leaveWaitingGame(ctx, host, seats, gameId, account.id, await playerOf(gameId, account));
        sendEmptyOk(res);
    });

    return router;
}
