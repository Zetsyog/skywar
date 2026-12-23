import { Router, type Request, type Response } from "express";
import { StatusCodes } from "http-status-codes";
import { type ZodType } from "zod";
import {
    BuildRequestSchema,
    DemolishRequestSchema,
    DestroyUnitsRequestSchema,
    DropRequestSchema,
    GameStatus,
    Race,
    ShipType,
    TravelOptionsSchema,
    TravelRequestSchema,
    YardCancelRequestSchema,
    YardSwapRequestSchema,
} from "@skywar/common";
import { addPlayer, attachIslandToPlayer, createGame, getIsland, getPlayer } from "./game.ts";
import { getLogger } from "./logger.ts";
import { HttpError, sendEmptyOk, sendOk } from "./network.ts";
import {
    addShipToIsland,
    cancelProduction,
    cancelTravel,
    demolishBuilding,
    destroyUnits,
    dropColonists,
    enqueueBuildingOrder,
    enqueueShipOrder,
    modifyTravel,
    startTravel,
    swapProduction,
    tick,
} from "./rules/index.ts";
import type { Game, GameConfig, Player } from "./state.ts";
import { fightView, gameView, islandView } from "./views.ts";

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
 * Validate a request body against its schema.
 * @throws HttpError 400 listing every problem
 */
function parseBody<T>(schema: ZodType<T>, body: unknown): T {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
        const detail = parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
        throw new HttpError(StatusCodes.BAD_REQUEST, "Invalid request body", detail);
    }
    return parsed.data;
}

/**
 * Identify the player making the request.
 * TODO(audit-2.1): real authentication. Until then the client may pick a player with
 * the X-Player-Id header (defaults to player 0).
 */
function resolvePlayer(req: Request, game: Game): Player {
    const header = req.header("x-player-id");
    const playerId = header === undefined ? 0 : parseId(header, "player");
    const player = getPlayer(game, playerId);
    if (!player) {
        throw new HttpError(StatusCodes.UNAUTHORIZED, "Not logged in", "Cannot find any player with the given id");
    }
    return player;
}

export interface StartGameOptions {
    /** Create fake players, give player 0 the first island and a starting fleet */
    devSeed?: boolean;
}

export class GameManager {
    /** Config given to every new game */
    config: GameConfig;
    poolSize: number;
    games = new Map<number, Game>();
    router: Router = Router();
    private nextGameId = 0;
    private timer: NodeJS.Timeout | undefined;

    constructor(config: GameConfig, poolSize: number) {
        this.config = config;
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
            sendOk(res, gameView(game, player));
        });

        // island info
        this.router.get("/:gid/island/:id", (req, res) => {
            const { game, player } = locals(res);
            const island = getIsland(game, parseId(req.params.id, "island"));
            if (!island) {
                throw new HttpError(
                    StatusCodes.NOT_FOUND,
                    "Island not found",
                    "Cannot find any island with the given id",
                );
            }
            sendOk(res, islandView(game, island, player));
        });

        // the history of a fight
        this.router.get("/:gid/fight/:id", (req, res) => {
            const { game, player } = locals(res);
            const id = parseId(req.params.id, "fight");
            const fight = game.fights.find((f) => f.id === id);
            const view = fight && fightView(fight, player);
            if (!view) {
                throw new HttpError(
                    StatusCodes.NOT_FOUND,
                    "Fight not found",
                    "Cannot find any fight with the given id",
                );
            }
            sendOk(res, view);
        });

        // start a construction
        this.router.post("/:gid/build", (req, res) => {
            const { game, player } = locals(res);
            const order = parseBody(BuildRequestSchema, req.body);
            if (order.kind === "building") {
                enqueueBuildingOrder(game, player.id, order.islandId, order.type, order.x, order.y);
            } else {
                enqueueShipOrder(game, player.id, order.islandId, order.type, order.count);
            }
            sendEmptyOk(res);
        });

        // cancel a construction, or its stack of ships
        this.router.post("/:gid/yard/cancel", (req, res) => {
            const { game, player } = locals(res);
            const order = parseBody(YardCancelRequestSchema, req.body);
            cancelProduction(game, player.id, order.islandId, order.index, order.group);
            sendEmptyOk(res);
        });

        // move a construction in the yard
        this.router.post("/:gid/yard/swap", (req, res) => {
            const { game, player } = locals(res);
            const order = parseBody(YardSwapRequestSchema, req.body);
            swapProduction(game, player.id, order.islandId, order.index, order.dest);
            sendEmptyOk(res);
        });

        // demolish a building
        this.router.post("/:gid/destroy", (req, res) => {
            const { game, player } = locals(res);
            const order = parseBody(DemolishRequestSchema, req.body);
            demolishBuilding(game, player.id, order.islandId, order.x, order.y);
            sendEmptyOk(res);
        });

        // send a fleet
        this.router.post("/:gid/travel", (req, res) => {
            const { game, player } = locals(res);
            const order = parseBody(TravelRequestSchema, req.body);
            startTravel(game, player.id, order.islandId, order.units, order.destId, order.options);
            sendEmptyOk(res);
        });

        // change what a fleet in flight does when it arrives
        this.router.patch("/:gid/travel/:id", (req, res) => {
            const { game, player } = locals(res);
            const options = parseBody(TravelOptionsSchema, req.body);
            modifyTravel(game, player.id, parseId(req.params.id, "travel"), options);
            sendEmptyOk(res);
        });

        // call a fleet back
        this.router.delete("/:gid/travel/:id", (req, res) => {
            const { game, player } = locals(res);
            cancelTravel(game, player.id, parseId(req.params.id, "travel"));
            sendEmptyOk(res);
        });

        // land colonists
        this.router.post("/:gid/drop", (req, res) => {
            const { game, player } = locals(res);
            const order = parseBody(DropRequestSchema, req.body);
            dropColonists(game, player.id, order.islandId, order.units);
            sendEmptyOk(res);
        });

        // scrap units
        this.router.post("/:gid/units/destroy", (req, res) => {
            const { game, player } = locals(res);
            const order = parseBody(DestroyUnitsRequestSchema, req.body);
            destroyUnits(game, player.id, order.units);
            sendEmptyOk(res);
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
                tick(game);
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
        const tickMs = this.config.TICK_DURATION * 1000;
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

        const game = createGame(this.nextGameId++, seed, { ...this.config });
        if (options.devSeed) {
            seedDevGame(game);
        }

        this.games.set(game.id, game);
        logger.info("game %d started (seed %s, %d islands)", game.id, seed, game.islands.length);
        return game;
    }

    getGame(id: number): Game | undefined {
        return this.games.get(id);
    }
}

/**
 * Dev-only bootstrap: fake players, player 0 owns island 0 with a fleet and a colonist.
 */
function seedDevGame(game: Game) {
    for (let i = 0; i < 5; i++) {
        addPlayer(game, `Player ${i}`, Race.RACE0);
    }
    attachIslandToPlayer(game, 0, 0);
    const home = getIsland(game, 0);
    if (home) {
        // 15 units, fewer than a townhall's unit limit (20), so ships can be built once it stands.
        // The Balloon can colonise a free island.
        for (let i = 0; i < 10; i++) addShipToIsland(game, home, ShipType.APICOPTER);
        addShipToIsland(game, home, ShipType.BALLOON);
    }
}
