import { Router, type Request, type Response } from "express";
import { StatusCodes } from "http-status-codes";
import { type ZodType } from "zod";
import {
    BuildRequestSchema,
    ChatWriteRequestSchema,
    DemolishRequestSchema,
    DestroyUnitsRequestSchema,
    DropRequestSchema,
    GameStatus,
    EnableTechnologyRequestSchema,
    JoinRequestSchema,
    ResearchModelsRequestSchema,
    ResearchOrderRequestSchema,
    ResearchSwapRequestSchema,
    SettleRequestSchema,
    TravelOptionsSchema,
    TravelRequestSchema,
    YardCancelRequestSchema,
    YardSwapRequestSchema,
    type Order,
} from "@skywar/common";
import {
    applyOrder,
    chatView,
    createGame,
    fightView,
    type Game,
    type GameConfig,
    gameView,
    getIsland,
    getPlayer,
    islandView,
    type Player,
    seedDevGame,
    tick,
} from "@skywar/engine";
import { GameEvents, type GameUpdate } from "./events.ts";
import { getLogger } from "./logger.ts";
import { HttpError, sendEmptyOk, sendOk } from "./network.ts";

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

/**
 * Apply an order of the player making the request, and answer with no content. The order is made after the
 * player is checked, so a request without a player is a 401 even when its body is wrong.
 * @param makeOrder parses the request into the order
 * @throws HttpError 401 when the request names no player, 400 when its body is wrong; GameRuleError when the rules
 * refuse the order
 */
function sendOrder(res: Response, makeOrder: () => Order) {
    const { game, player } = playerLocals(res);
    applyOrder(game, player.id, makeOrder());
    sendEmptyOk(res);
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
            const { playerId } = applyOrder(game, null, { kind: "join", ...order });
            sendOk(res, { type: "players", id: playerId.toString(), attributes: { playerId } });
        });

        // take a start island
        this.router.post("/:gid/settle", (req, res) => {
            sendOrder(res, () => ({ kind: "settle", ...parseBody(SettleRequestSchema, req.body) }));
        });

        // research queue
        this.router.put("/:gid/research", (req, res) => {
            sendOrder(res, () => ({ kind: "setResearch", ...parseBody(ResearchOrderRequestSchema, req.body) }));
        });

        this.router.post("/:gid/research/swap", (req, res) => {
            sendOrder(res, () => ({ kind: "swapResearch", ...parseBody(ResearchSwapRequestSchema, req.body) }));
        });

        this.router.put("/:gid/research/models", (req, res) => {
            sendOrder(res, () => ({ kind: "saveResearchModels", ...parseBody(ResearchModelsRequestSchema, req.body) }));
        });

        // switch a technology on or off
        this.router.post("/:gid/technology", (req, res) => {
            sendOrder(res, () => ({ kind: "enableTechnology", ...parseBody(EnableTechnologyRequestSchema, req.body) }));
        });

        // chat: the messages the player can read, after `since` when given
        this.router.get("/:gid/chat", (req, res) => {
            const { game, player } = playerLocals(res);
            const since = typeof req.query.since === "string" ? parseId(req.query.since, "message") : -1;
            sendOk(res, chatView(game, player, since));
        });

        this.router.post("/:gid/chat", (req, res) => {
            sendOrder(res, () => ({
                kind: "writeChat",
                ...parseBody(ChatWriteRequestSchema, req.body),
                time: Date.now(),
            }));
        });

        // leave the game
        this.router.post("/:gid/giveup", (_req, res) => {
            sendOrder(res, () => ({ kind: "giveUp" }));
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
            sendOrder(res, () => {
                const order = parseBody(BuildRequestSchema, req.body);
                return order.kind === "building"
                    ? { ...order, kind: "buildBuilding" }
                    : { ...order, kind: "buildShip" };
            });
        });

        // cancel a construction, or its stack of ships
        this.router.post("/:gid/yard/cancel", (req, res) => {
            sendOrder(res, () => ({ kind: "cancelProduction", ...parseBody(YardCancelRequestSchema, req.body) }));
        });

        // move a construction in the yard
        this.router.post("/:gid/yard/swap", (req, res) => {
            sendOrder(res, () => ({ kind: "swapProduction", ...parseBody(YardSwapRequestSchema, req.body) }));
        });

        // demolish a building
        this.router.post("/:gid/destroy", (req, res) => {
            sendOrder(res, () => ({ kind: "demolish", ...parseBody(DemolishRequestSchema, req.body) }));
        });

        // send a fleet
        this.router.post("/:gid/travel", (req, res) => {
            sendOrder(res, () => ({ kind: "sendTravel", ...parseBody(TravelRequestSchema, req.body) }));
        });

        // change what a fleet in flight does when it arrives
        this.router.patch("/:gid/travel/:id", (req, res) => {
            sendOrder(res, () => ({
                kind: "modifyTravel",
                options: parseBody(TravelOptionsSchema, req.body),
                travelId: parseId(req.params.id, "travel"),
            }));
        });

        // call a fleet back
        this.router.delete("/:gid/travel/:id", (req, res) => {
            sendOrder(res, () => ({ kind: "cancelTravel", travelId: parseId(req.params.id, "travel") }));
        });

        // land colonists
        this.router.post("/:gid/drop", (req, res) => {
            sendOrder(res, () => ({ kind: "dropColonists", ...parseBody(DropRequestSchema, req.body) }));
        });

        // scrap units
        this.router.post("/:gid/units/destroy", (req, res) => {
            sendOrder(res, () => ({ kind: "destroyUnits", ...parseBody(DestroyUnitsRequestSchema, req.body) }));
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
