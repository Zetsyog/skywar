import { Router, type Request, type Response } from "express";
import { StatusCodes } from "http-status-codes";
import { type ZodType } from "zod";
import {
    BuildRequestSchema,
    ChatWriteRequestSchema,
    DemolishRequestSchema,
    DestroyUnitsRequestSchema,
    DropRequestSchema,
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
import { HttpError, sendEmptyOk, sendOk } from "../network.ts";
import type { GameEvents } from "./events.ts";
import type { GameHost } from "./gameHost.ts";

interface GameLocals {
    gameId: number;
    /** Null for someone who has not joined the game */
    playerId: number | null;
}

function locals(res: Response): GameLocals {
    return res.locals as GameLocals;
}

/**
 * @returns the game and the player making the request
 * @throws HttpError 401 when the request names no player
 */
function playerLocals(res: Response): { gameId: number; playerId: number } {
    const { gameId, playerId } = locals(res);
    if (playerId === null) {
        throw new HttpError(StatusCodes.UNAUTHORIZED, "Not logged in", "Join the game first (X-Player-Id header)");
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
 * X-Player-Id header it got when joining, or the `player` query parameter where it cannot set a header (the event
 * stream). Without either, a dev game answers as player 0 and any other game as someone who has not joined.
 */
function resolvePlayer(req: Request, host: GameHost, gameId: number): number | null {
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
export function createGameRouter(host: GameHost, events: GameEvents): Router {
    const router = Router();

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

    // Every /:gid route gets res.locals.gameId and res.locals.playerId
    router.param("gid", (req, res, next, value: string) => {
        const gameId = parseId(value, "game");
        if (!host.has(gameId)) throw notFound("Game");
        res.locals.gameId = gameId;
        res.locals.playerId = resolvePlayer(req, host, gameId);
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

    router.put("/:gid/research/models", (req, res) => {
        sendOrder(res, () => ({ kind: "saveResearchModels", ...parseBody(ResearchModelsRequestSchema, req.body) }));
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

    // leave the game
    router.post("/:gid/giveup", (_req, res) => {
        sendOrder(res, () => ({ kind: "giveUp" }));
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
