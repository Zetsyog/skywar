import { BuildRequestSchema, GameStatus, Race, ShipType } from "@skywar/common";
import { Router, type Request, type Response } from "express";
import { StatusCodes } from "http-status-codes";
import { Game } from "./Game.ts";
import type { GameLogic } from "./GameLogic.ts";
import { HttpError, Network } from "./Network.ts";
import Player, { PlayerProfile } from "./Player.ts";
import WorldGenerator from "./WorldGenerator.ts";
import { getLogger } from "./logger.ts";

const logger = getLogger("GameManager");

interface GameLocals {
    game: Game;
    player: Player;
}

function locals(res: Response): GameLocals {
    return res.locals as GameLocals;
}

function parseId(raw: string | undefined, what: string): number {
    const id = Number(raw);
    if (raw === undefined || !Number.isInteger(id) || id < 0) {
        throw new HttpError(StatusCodes.BAD_REQUEST, `Invalid ${what} id`, `${what} id must be a non-negative integer`);
    }
    return id;
}

/**
 * Identify the player making the request.
 * TODO: real authentication. Until then the client may pick a player with
 * the X-Player-Id header (defaults to player 0).
 */
function resolvePlayer(req: Request, game: Game): Player {
    const header = req.header("x-player-id");
    const playerId = header === undefined ? 0 : parseId(header, "player");
    const player = game.getPlayer(playerId);
    if (!player) {
        throw new HttpError(StatusCodes.UNAUTHORIZED, "Not logged in", "Cannot find any player with the given id");
    }
    return player;
}

export interface StartGameOptions {
    /** Create fake players, give player 0 the first island and a starting fleet */
    devSeed?: boolean;
}

export default class GameManager {
    logic: GameLogic;
    poolSize: number;
    games = new Map<number, Game>();
    router: Router = Router();
    worldGenerator = new WorldGenerator();
    private nextGameId = 0;
    private timer: NodeJS.Timeout | undefined;

    constructor(logic: GameLogic, poolSize: number) {
        this.logic = logic;
        this.poolSize = poolSize;
        this.initRouter();
    }

    private initRouter() {
        // Every /:gid route gets res.locals.game and res.locals.player
        this.router.param("gid", (req, res, next, value: string) => {
            const game = this.getGame(parseId(value, "game"));
            if (!game) {
                throw new HttpError(StatusCodes.NOT_FOUND, "Game not found", "Cannot find any game with the given id");
            }
            res.locals.game = game;
            res.locals.player = resolvePlayer(req, game);
            next();
        });

        // game info
        this.router.get("/:gid", (_req, res) => {
            const { game, player } = locals(res);
            Network.sendOkResponseWithData(res, game.getGameInfo(player));
        });

        // island info
        this.router.get("/:gid/island/:id", (req, res) => {
            const { game, player } = locals(res);
            const island = game.getIsland(parseId(req.params.id, "island"));
            if (!island) {
                throw new HttpError(
                    StatusCodes.NOT_FOUND,
                    "Island not found",
                    "Cannot find any island with the given id",
                );
            }
            const info = island.owner === player ? island.getIslandInfo() : island.getPublicIslandInfo();
            Network.sendOkResponseWithData(res, info);
        });

        // start a construction
        this.router.post("/:gid/build", (req, res) => {
            const { game, player } = locals(res);
            const parsed = BuildRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                const detail = parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
                throw new HttpError(StatusCodes.BAD_REQUEST, "Invalid request body", detail);
            }
            const order = parsed.data;
            if (order.kind === "building") {
                this.logic.enqueueBuildingConstructionOrder(
                    game,
                    player.id,
                    order.islandId,
                    order.type,
                    order.x,
                    order.y,
                );
            } else {
                this.logic.enqueueShipConstructionOrder(game, player.id, order.islandId, order.type);
            }
            Network.sendEmptyOkResponse(res);
        });
    }

    /**
     * Advance every running game by one tick. An error in one game is logged
     * and does not stop the others (or the process).
     */
    update() {
        for (const game of this.games.values()) {
            if (game.status !== GameStatus.PLAY) continue;
            try {
                this.logic.update(game);
            } catch (e) {
                logger.error(
                    "game %d: tick %d failed: %s",
                    game.id,
                    game.currentTime,
                    e instanceof Error ? e.stack : e,
                );
            }
        }
    }

    /**
     * Run update() every TICK_DURATION seconds. Ticks are scheduled against
     * the wall clock so they do not drift, and missed ticks are caught up.
     */
    start() {
        const tickMs = this.logic.config.TICK_DURATION * 1000;
        const origin = Date.now();
        let ticks = 0;
        const loop = () => {
            const due = Math.floor((Date.now() - origin) / tickMs) + 1;
            while (ticks < due) {
                this.update();
                ticks++;
            }
            this.timer = setTimeout(loop, origin + ticks * tickMs - Date.now());
        };
        loop();
    }

    stop() {
        clearTimeout(this.timer);
        this.timer = undefined;
    }

    startGame(seed: string, options: StartGameOptions = {}): Game {
        if (this.games.size >= this.poolSize) throw new Error("Game pool is full");

        const game = new Game(this.nextGameId++, seed, this.logic.config.TICK_DURATION);
        const { islands, mapHeight, mapWidth } = this.worldGenerator.generate(game.rng, this.logic.config);
        game.islands = islands;
        game.mapHeight = mapHeight;
        game.mapWidth = mapWidth;

        if (options.devSeed) {
            this.seedDevGame(game);
        }

        this.games.set(game.id, game);
        logger.info("game %d started (seed %s, %d islands)", game.id, seed, islands.length);
        return game;
    }

    /**
     * Dev-only bootstrap: fake players, player 0 owns island 0 with a fleet.
     */
    private seedDevGame(game: Game) {
        for (let i = 0; i < 5; i++) {
            const player = new Player(i, Race.RACE0, new PlayerProfile("Player " + i));
            player.material = this.logic.config.START_MATERIAL;
            player.ether = this.logic.config.START_ETHER;
            game.players.push(player);
        }
        game.attachIslandToPlayer(0, 0);
        const home = game.getIsland(0);
        if (home) {
            for (let i = 0; i < 30; i++) this.logic.addShipToIsland(game, home, ShipType.APICOPTER);
        }
    }

    getGame(id: number): Game | undefined {
        return this.games.get(id);
    }
}
