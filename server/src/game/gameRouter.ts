import { Router, type Request, type RequestHandler, type Response } from "express";
import { StatusCodes } from "http-status-codes";
import {
    BuildRequestSchema,
    ChatReportRequestSchema,
    ChatWriteRequestSchema,
    DemolishRequestSchema,
    DestroyUnitsRequestSchema,
    DropRequestSchema,
    EnableTechnologyRequestSchema,
    JoinRequestSchema,
    ResearchOrderRequestSchema,
    ResearchSwapRequestSchema,
    SettleRequestSchema,
    TravelOptionsSchema,
    TravelRequestSchema,
    YardCancelRequestSchema,
    YardSwapRequestSchema,
    type Order,
    REPORT_CONTEXT_AFTER,
    REPORT_CONTEXT_BEFORE,
    type ReportedMessage,
} from "@skywar/common";
import { HttpError, parseBody, sendEmptyOk, sendOk } from "../network.ts";
import type { GameEvents } from "./events.ts";
import type { GameHost } from "./gameHost.ts";

interface GameLocals {
    gameId: number;
    /** Null for someone who has not joined the game */
    playerId: number | null;
    /** Whoever makes the request is known (a session, or a player id on a dev game): not in the game is 403, not 401 */
    known: boolean;
}

/** Who plays a game, when the players are accounts */
export interface GameSeats {
    /** Reads the session of the request into res.locals, for `accountOf` */
    session: RequestHandler;
    /** @returns the account logged in, if any (after `session`) */
    accountOf(res: Response): number | undefined;
    /** @returns the account's player in the game, or null when it is not in it */
    playerOf(gameId: number, accountId: number): Promise<number | null>;
    /** @returns once what the game brought its accounts so far is written */
    written?(gameId: number): Promise<void>;
    /** Keep a chat message a player reports, for the admins; none: chat reports are refused */
    report?(report: ChatReport): Promise<void>;
}

/** A chat message a player reports, and the messages around it they could read */
export interface ChatReport {
    gameId: number;
    messageId: number;
    /** The account that reports it */
    accountId: number;
    /** The player who wrote it */
    senderId: number;
    reason: string;
    /** Oldest first, the message among them */
    context: ReportedMessage[];
}

export interface GameRouterOptions {
    /**
     * The players are accounts: but on a dev game, the player comes from the session, and joining is the game
     * browser's. Without it, every game takes the X-Player-Id header (the tests of the game routes).
     */
    seats?: GameSeats;
}

function locals(res: Response): GameLocals {
    return res.locals as GameLocals;
}

/**
 * @returns the game and the player making the request
 * @throws HttpError 401 when the request names no one, 403 when whoever makes it is not in the game
 */
function playerLocals(res: Response): { gameId: number; playerId: number } {
    const { gameId, playerId, known } = locals(res);
    if (playerId === null) {
        if (known) throw new HttpError(StatusCodes.FORBIDDEN, "Not in this game", "You do not play this game");
        throw new HttpError(StatusCodes.UNAUTHORIZED, "Not logged in", "Log in first");
    }
    return { gameId, playerId };
}

function parseId(raw: string | undefined, what: string): number {
    const id = Number(raw);
    if (raw === undefined || !Number.isInteger(id) || id < 0) {
        throw new HttpError(StatusCodes.BAD_REQUEST, `Invalid ${what} id`, `${what} id must be a non-negative integer`);
    }
    return id;
}

/**
 * Identify the player of a dev game, or of any game when the players are no accounts: the client names its player
 * with the X-Player-Id header it got when joining, or the `player` query parameter where it cannot set a header (the
 * event stream). Without either, a dev game answers as player 0 and any other game as someone who has not joined.
 */
function headerPlayer(req: Request, host: GameHost, gameId: number): number | null {
    const query = req.query.player;
    const header = req.header("x-player-id") ?? (typeof query === "string" ? query : undefined);
    if (header === undefined) return host.isDevGame(gameId) && host.hasPlayer(gameId, 0) ? 0 : null;
    const playerId = parseId(header, "player");
    if (!host.hasPlayer(gameId, playerId)) {
        throw new HttpError(StatusCodes.UNAUTHORIZED, "Not logged in", "Cannot find any player with the given id");
    }
    return playerId;
}

function notFound(what: string): HttpError {
    return new HttpError(
        StatusCodes.NOT_FOUND,
        `${what} not found`,
        `Cannot find any ${what.toLowerCase()} with the given id`,
    );
}

/**
 * The `/game` routes: they turn requests into orders and view requests for the host, and the host's documents into
 * responses. They hold no game and no rule.
 * @param events the open event streams, which the routes add to
 */
export function createGameRouter(host: GameHost, events: GameEvents, options: GameRouterOptions = {}): Router {
    const router = Router();
    const { seats } = options;

    /** @returns who makes the request, and their player in the game */
    async function identify(req: Request, res: Response, gameId: number): Promise<Omit<GameLocals, "gameId">> {
        if (!seats || host.isDevGame(gameId)) {
            const playerId = headerPlayer(req, host, gameId);
            return { playerId, known: playerId !== null };
        }
        await new Promise<void>((resolve, reject) => {
            seats.session(req, res, (err?: unknown) => {
                if (err) reject(err instanceof Error ? err : new Error("reading the session failed"));
                else resolve();
            });
        });
        const accountId = seats.accountOf(res);
        if (accountId === undefined) return { playerId: null, known: false };
        const playerId = await seats.playerOf(gameId, accountId);
        // A player still in the game, not one who left it
        return { playerId: playerId !== null && host.hasPlayer(gameId, playerId) ? playerId : null, known: true };
    }

    /**
     * Apply an order of the player making the request, and answer with no content. The order is made after the
     * player is checked, so a request without a player is a 401 even when its body is wrong.
     * @param makeOrder parses the request into the order
     * @throws HttpError 401 when the request names no player, 400 when its body is wrong; GameRuleError when the
     * rules refuse the order
     */
    function sendOrder(res: Response, makeOrder: () => Order) {
        const { gameId, playerId } = playerLocals(res);
        host.applyOrder(gameId, playerId, makeOrder());
        sendEmptyOk(res);
    }

    /**
     * Answer with a view, or with 304 Not Modified when the client already has it. The tag names the game's
     * revision and the player, so the view is only made when it may have changed. The client revalidates each time
     * (`no-cache`), and its cache tells players apart (`Vary`).
     * @param makeView gives the view, or undefined when there is nothing of that id
     * @param what what the view is of, for the 404
     */
    function sendView(req: Request, res: Response, makeView: () => unknown, what: string) {
        const { gameId, playerId } = locals(res);
        res.set("Cache-Control", "private, no-cache");
        res.vary("X-Player-Id");
        res.vary("Cookie");
        res.set("ETag", `"${host.revision(gameId)}.${playerId === null ? "none" : playerId.toString()}"`);
        if (req.fresh) {
            res.status(StatusCodes.NOT_MODIFIED).end();
            return;
        }
        const view = makeView();
        if (view === undefined) {
            res.removeHeader("ETag");
            throw notFound(what);
        }
        sendOk(res, view);
    }

    // Every /:gid route gets res.locals.gameId, playerId and known
    router.use("/:gid", async (req, res, next) => {
        const gameId = parseId(req.params.gid, "game");
        if (!host.has(gameId)) throw notFound("Game");
        Object.assign(res.locals, { gameId, ...(await identify(req, res, gameId)) } satisfies GameLocals);
        next();
    });

    // push updates (server-sent events)
    router.get("/:gid/events", (req, res) => {
        const { gameId, playerId } = locals(res);
        events.subscribe(host, gameId, playerId, req, res);
    });

    // game info
    router.get("/:gid", (req, res) => {
        const { gameId, playerId } = locals(res);
        sendView(req, res, () => host.view(gameId, playerId, { kind: "game" }), "Game");
    });

    // join a game that has not started
    router.post("/:gid/join", (req, res) => {
        if (seats && !host.isDevGame(locals(res).gameId)) {
            throw new HttpError(StatusCodes.FORBIDDEN, "Join from the website", "Join this game from the game browser");
        }
        const order = parseBody(JoinRequestSchema, req.body);
        const { playerId } = host.applyOrder(locals(res).gameId, null, { kind: "join", ...order });
        sendOk(res, { type: "players", id: playerId.toString(), attributes: { playerId } });
    });

    // take a start island
    router.post("/:gid/settle", (req, res) => {
        sendOrder(res, () => ({ kind: "settle", ...parseBody(SettleRequestSchema, req.body) }));
    });

    // research queue
    router.put("/:gid/research", (req, res) => {
        sendOrder(res, () => ({ kind: "setResearch", ...parseBody(ResearchOrderRequestSchema, req.body) }));
    });

    router.post("/:gid/research/swap", (req, res) => {
        sendOrder(res, () => ({ kind: "swapResearch", ...parseBody(ResearchSwapRequestSchema, req.body) }));
    });

    // switch a technology on or off
    router.post("/:gid/technology", (req, res) => {
        sendOrder(res, () => ({ kind: "enableTechnology", ...parseBody(EnableTechnologyRequestSchema, req.body) }));
    });

    // chat: the messages the player can read, after `since` when given
    router.get("/:gid/chat", (req, res) => {
        const { gameId, playerId } = playerLocals(res);
        const since = typeof req.query.since === "string" ? parseId(req.query.since, "message") : -1;
        sendView(req, res, () => host.view(gameId, playerId, { kind: "chat", since }), "Chat");
    });

    router.post("/:gid/chat", (req, res) => {
        sendOrder(res, () => ({
            kind: "writeChat",
            ...parseBody(ChatWriteRequestSchema, req.body),
            time: Date.now(),
        }));
    });

    // report a message of another player to the admins, with the messages around it
    router.post("/:gid/chat/:id/report", async (req, res) => {
        const { gameId, playerId } = playerLocals(res);
        const messageId = parseId(req.params.id, "message");
        const accountId = seats?.accountOf(res);
        if (!seats?.report || accountId === undefined || host.isDevGame(gameId)) {
            throw new HttpError(StatusCodes.NOT_FOUND, "No chat reports", "This game's players are no accounts");
        }
        const { reason } = parseBody(ChatReportRequestSchema, req.body);
        const chat = host.view(gameId, playerId, { kind: "chat", since: -1 });
        const at = chat.findIndex((m) => m.id === messageId);
        const message = chat[at];
        if (!message) throw notFound("Message");
        if (message.from === playerId) {
            throw new HttpError(StatusCodes.BAD_REQUEST, "Own message", "A player cannot report their own message");
        }
        const names = new Map(
            host.view(gameId, playerId, { kind: "game" }).attributes.players.map((p) => [p.id, p.name]),
        );
        const context = chat
            .slice(Math.max(0, at - REPORT_CONTEXT_BEFORE), at + 1 + REPORT_CONTEXT_AFTER)
            .map((m) => ({ id: m.id, from: m.from, fromName: names.get(m.from) ?? "", text: m.text, time: m.time }));
        await seats.report({ gameId, messageId, accountId, senderId: message.from, reason, context });
        sendEmptyOk(res);
    });

    // leave the game: answers once the account is free to join another
    router.post("/:gid/giveup", async (_req, res) => {
        const { gameId, playerId } = playerLocals(res);
        host.applyOrder(gameId, playerId, { kind: "giveUp" });
        await seats?.written?.(gameId);
        sendEmptyOk(res);
    });

    // island info
    router.get("/:gid/island/:id", (req, res) => {
        const { gameId, playerId } = locals(res);
        const islandId = parseId(req.params.id, "island");
        sendView(req, res, () => host.view(gameId, playerId, { kind: "island", islandId }), "Island");
    });

    // the history of a fight
    router.get("/:gid/fight/:id", (req, res) => {
        const { gameId, playerId } = playerLocals(res);
        const fightId = parseId(req.params.id, "fight");
        sendView(req, res, () => host.view(gameId, playerId, { kind: "fight", fightId }), "Fight");
    });

    // start a construction
    router.post("/:gid/build", (req, res) => {
        sendOrder(res, () => {
            const order = parseBody(BuildRequestSchema, req.body);
            return order.kind === "building" ? { ...order, kind: "buildBuilding" } : { ...order, kind: "buildShip" };
        });
    });

    // cancel a construction, or its stack of ships
    router.post("/:gid/yard/cancel", (req, res) => {
        sendOrder(res, () => ({ kind: "cancelProduction", ...parseBody(YardCancelRequestSchema, req.body) }));
    });

    // move a construction in the yard
    router.post("/:gid/yard/swap", (req, res) => {
        sendOrder(res, () => ({ kind: "swapProduction", ...parseBody(YardSwapRequestSchema, req.body) }));
    });

    // demolish a building
    router.post("/:gid/destroy", (req, res) => {
        sendOrder(res, () => ({ kind: "demolish", ...parseBody(DemolishRequestSchema, req.body) }));
    });

    // send a fleet
    router.post("/:gid/travel", (req, res) => {
        sendOrder(res, () => ({ kind: "sendTravel", ...parseBody(TravelRequestSchema, req.body) }));
    });

    // change what a fleet in flight does when it arrives
    router.patch("/:gid/travel/:id", (req, res) => {
        sendOrder(res, () => ({
            kind: "modifyTravel",
            options: parseBody(TravelOptionsSchema, req.body),
            travelId: parseId(req.params.id, "travel"),
        }));
    });

    // call a fleet back
    router.delete("/:gid/travel/:id", (req, res) => {
        sendOrder(res, () => ({ kind: "cancelTravel", travelId: parseId(req.params.id, "travel") }));
    });

    // land colonists
    router.post("/:gid/drop", (req, res) => {
        sendOrder(res, () => ({ kind: "dropColonists", ...parseBody(DropRequestSchema, req.body) }));
    });

    // scrap units
    router.post("/:gid/units/destroy", (req, res) => {
        sendOrder(res, () => ({ kind: "destroyUnits", ...parseBody(DestroyUnitsRequestSchema, req.body) }));
    });

    return router;
}
