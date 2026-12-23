import { Router, type Request, type Response } from "express";
import { StatusCodes } from "http-status-codes";
import { type ZodType } from "zod";
import {
    BuildingType,
    buildingFootprint,
    buildingSize,
    BuildRequestSchema,
    ChatWriteRequestSchema,
    DemolishRequestSchema,
    DestroyUnitsRequestSchema,
    DropRequestSchema,
    GameStatus,
    ISLAND_GRID_MAX,
    EnableTechnologyRequestSchema,
    JoinRequestSchema,
    ResearchModelsRequestSchema,
    ResearchOrderRequestSchema,
    ResearchSwapRequestSchema,
    mapDistance,
    Race,
    SettleRequestSchema,
    ShipType,
    TravelOptionsSchema,
    TravelRequestSchema,
    YardCancelRequestSchema,
    YardSwapRequestSchema,
} from "@skywar/common";
import { GameEvents, type GameUpdate } from "./events.ts";
import { createGame, getIsland, getPlayer } from "./game.ts";
import { getLogger } from "./logger.ts";
import { HttpError, sendEmptyOk, sendOk } from "./network.ts";
import {
    addShipToIsland,
    checkBuildingPlacement,
    cancelProduction,
    cancelTravel,
    demolishBuilding,
    destroyUnits,
    dropColonists,
    enableTechnology,
    enqueueBuildingOrder,
    enqueueShipOrder,
    giveUp,
    writeChat,
    joinGame,
    modifyTravel,
    saveResearchModels,
    setResearchOrder,
    settle,
    startTravel,
    swapProduction,
    swapResearch,
    tick,
} from "./rules/index.ts";
import type { Game, GameConfig, Island, Player } from "./state.ts";
import { chatView, fightView, gameView, islandView } from "./views.ts";

const logger = getLogger("GameManager");

interface GameLocals {
    game: Game;
    /** Undefined for someone who has not joined the game */
    player: Player | undefined;
}

function locals(res: Response): GameLocals {
    return res.locals as GameLocals;
}

/**
 * @returns the game and the player making the request
 * @throws HttpError 401 when the request names no player
 */
function playerLocals(res: Response): { game: Game; player: Player } {
    const { game, player } = locals(res);
    if (!player) {
        throw new HttpError(StatusCodes.UNAUTHORIZED, "Not logged in", "Join the game first (X-Player-Id header)");
    }
    return { game, player };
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
 * TODO(audit-2.1): real authentication. Until then the client names its player with the
 * X-Player-Id header it got when joining. Without it, a dev game answers as player 0 and
 * any other game as someone who has not joined.
 */
function resolvePlayer(req: Request, game: Game, isDevGame: boolean): Player | undefined {
    const header = req.header("x-player-id");
    if (header === undefined) return isDevGame ? getPlayer(game, 0) : undefined;
    const player = getPlayer(game, parseId(header, "player"));
    if (!player) {
        throw new HttpError(StatusCodes.UNAUTHORIZED, "Not logged in", "Cannot find any player with the given id");
    }
    return player;
}

/** What a game's event stream says: public, so it needs no player */
function gameUpdate(game: Game): GameUpdate {
    return { tick: game.currentTime, status: game.status };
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
    /** Games seeded for development: a request without a player is player 0's */
    private devGames = new Set<number>();
    router: Router = Router();
    /** Open event streams, told about every tick and every accepted order */
    events = new GameEvents();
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
            res.locals.player = resolvePlayer(req, game, this.devGames.has(game.id));
            // An accepted order changes the game: tell its clients (joins too, for the lobbies)
            if (req.method !== "GET") {
                res.on("finish", () => {
                    if (res.statusCode < 400) this.publish(game);
                });
            }
            next();
        });

        // push updates (server-sent events)
        this.router.get("/:gid/events", (req, res) => {
            const { game } = locals(res);
            this.events.subscribe(game.id, req, res, gameUpdate(game));
        });

        // game info
        this.router.get("/:gid", (_req, res) => {
            const { game, player } = locals(res);
            sendOk(res, gameView(game, player));
        });

        // join a game that has not started
        this.router.post("/:gid/join", (req, res) => {
            const { game } = locals(res);
            const order = parseBody(JoinRequestSchema, req.body);
            const player = joinGame(game, order.name, order.race);
            sendOk(res, { type: "players", id: player.id.toString(), attributes: { playerId: player.id } });
        });

        // take a start island
        this.router.post("/:gid/settle", (req, res) => {
            const { game, player } = playerLocals(res);
            const order = parseBody(SettleRequestSchema, req.body);
            settle(game, player.id, order.islandId, order.x, order.y);
            sendEmptyOk(res);
        });

        // research queue
        this.router.put("/:gid/research", (req, res) => {
            const { game, player } = playerLocals(res);
            const order = parseBody(ResearchOrderRequestSchema, req.body);
            setResearchOrder(game, player.id, order.list);
            sendEmptyOk(res);
        });

        this.router.post("/:gid/research/swap", (req, res) => {
            const { game, player } = playerLocals(res);
            const order = parseBody(ResearchSwapRequestSchema, req.body);
            swapResearch(game, player.id, order.a, order.b);
            sendEmptyOk(res);
        });

        this.router.put("/:gid/research/models", (req, res) => {
            const { game, player } = playerLocals(res);
            const order = parseBody(ResearchModelsRequestSchema, req.body);
            saveResearchModels(game, player.id, order.models);
            sendEmptyOk(res);
        });

        // switch a technology on or off
        this.router.post("/:gid/technology", (req, res) => {
            const { game, player } = playerLocals(res);
            const order = parseBody(EnableTechnologyRequestSchema, req.body);
            enableTechnology(game, player.id, order.technology, order.enabled);
            sendEmptyOk(res);
        });

        // chat: the messages the player can read, after `since` when given
        this.router.get("/:gid/chat", (req, res) => {
            const { game, player } = playerLocals(res);
            const since = typeof req.query.since === "string" ? parseId(req.query.since, "message") : -1;
            sendOk(res, chatView(game, player, since));
        });

        this.router.post("/:gid/chat", (req, res) => {
            const { game, player } = playerLocals(res);
            const order = parseBody(ChatWriteRequestSchema, req.body);
            writeChat(game, player.id, order.text, order.channel, Date.now());
            sendEmptyOk(res);
        });

        // leave the game
        this.router.post("/:gid/giveup", (_req, res) => {
            const { game, player } = playerLocals(res);
            giveUp(game, player.id);
            sendEmptyOk(res);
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
            const { game, player } = playerLocals(res);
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
            const { game, player } = playerLocals(res);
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
            const { game, player } = playerLocals(res);
            const order = parseBody(YardCancelRequestSchema, req.body);
            cancelProduction(game, player.id, order.islandId, order.index, order.group);
            sendEmptyOk(res);
        });

        // move a construction in the yard
        this.router.post("/:gid/yard/swap", (req, res) => {
            const { game, player } = playerLocals(res);
            const order = parseBody(YardSwapRequestSchema, req.body);
            swapProduction(game, player.id, order.islandId, order.index, order.dest);
            sendEmptyOk(res);
        });

        // demolish a building
        this.router.post("/:gid/destroy", (req, res) => {
            const { game, player } = playerLocals(res);
            const order = parseBody(DemolishRequestSchema, req.body);
            demolishBuilding(game, player.id, order.islandId, order.x, order.y);
            sendEmptyOk(res);
        });

        // send a fleet
        this.router.post("/:gid/travel", (req, res) => {
            const { game, player } = playerLocals(res);
            const order = parseBody(TravelRequestSchema, req.body);
            startTravel(game, player.id, order.islandId, order.units, order.destId, order.options);
            sendEmptyOk(res);
        });

        // change what a fleet in flight does when it arrives
        this.router.patch("/:gid/travel/:id", (req, res) => {
            const { game, player } = playerLocals(res);
            const options = parseBody(TravelOptionsSchema, req.body);
            modifyTravel(game, player.id, parseId(req.params.id, "travel"), options);
            sendEmptyOk(res);
        });

        // call a fleet back
        this.router.delete("/:gid/travel/:id", (req, res) => {
            const { game, player } = playerLocals(res);
            cancelTravel(game, player.id, parseId(req.params.id, "travel"));
            sendEmptyOk(res);
        });

        // land colonists
        this.router.post("/:gid/drop", (req, res) => {
            const { game, player } = playerLocals(res);
            const order = parseBody(DropRequestSchema, req.body);
            dropColonists(game, player.id, order.islandId, order.units);
            sendEmptyOk(res);
        });

        // scrap units
        this.router.post("/:gid/units/destroy", (req, res) => {
            const { game, player } = playerLocals(res);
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
                this.publish(game);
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
        this.events.close();
    }

    private publish(game: Game) {
        this.events.publish(game.id, gameUpdate(game));
    }

    startGame(seed: string, options: StartGameOptions = {}): Game {
        if (this.games.size >= this.poolSize) throw new Error("Game pool is full");

        const game = createGame(this.nextGameId++, seed, { ...this.config });
        if (options.devSeed) {
            seedDevGame(game);
            this.devGames.add(game.id);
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
 * @returns a tile where the player may put a townhall on the island, outside its 3×3 centre
 * (the end-to-end tests build there), or null when there is none
 */
function townhallTile(game: Game, player: Player, island: Island): { x: number; y: number } | null {
    for (let x = 0; x < ISLAND_GRID_MAX; x++) {
        for (let y = 0; y < ISLAND_GRID_MAX; y++) {
            const covers = buildingFootprint(x, y, buildingSize(BuildingType.TOWNHALL));
            if (covers.some((t) => t.x >= 11 && t.x <= 13 && t.y >= 11 && t.y <= 13)) continue;
            if (checkBuildingPlacement(game, player, island, BuildingType.TOWNHALL, x, y) === null) return { x, y };
        }
    }
    return null;
}

/**
 * Dev-only bootstrap, through the same rules as a real game: fake players join and settle,
 * player 0 on island 0 and the others on the islands farthest from it (so the ones near
 * player 0 stay free), which starts the game. Player 0 gets a fleet and a colonist.
 */
function seedDevGame(game: Game) {
    const home = getIsland(game, 0);
    if (!home) throw new Error("the world has no island 0");
    const byDistance = game.islands
        .filter((i) => i !== home)
        .sort((a, b) => mapDistance(b, home) - mapDistance(a, home));
    const starts = [home, ...byDistance];
    for (let i = 0; i < game.config.PLAYERS_MAX; i++) {
        const player = joinGame(game, `Player ${i.toString()}`, Race.RACE0);
        const island = starts.find((s) => s.ownerId === null && townhallTile(game, player, s) !== null);
        const tile = island && townhallTile(game, player, island);
        if (!island || !tile) throw new Error("no island left to settle a dev player on");
        settle(game, player.id, island.id, tile.x, tile.y);
    }
    // 11 units, fewer than a townhall's unit limit (20), so ships can be built.
    // The Balloon can colonise a free island.
    for (let i = 0; i < 10; i++) addShipToIsland(game, home, ShipType.APICOPTER);
    addShipToIsland(game, home, ShipType.BALLOON);
}
