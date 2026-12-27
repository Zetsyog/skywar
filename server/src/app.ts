import compression from "compression";
import cors from "cors";
import express, { type ErrorRequestHandler, type Express } from "express";
import { StatusCodes } from "http-status-codes";
import { GameRuleError } from "@skywar/engine";
import { GameEvents } from "./events.ts";
import type { GameHost } from "./gameHost.ts";
import { createGameRouter } from "./gameRouter.ts";
import { getLogger } from "./logger.ts";
import { HttpError, sendError } from "./network.ts";

const logger = getLogger("http");

export interface AppOptions {
    /** Allowed CORS origin. Undefined disables CORS headers (same-origin only). */
    clientOrigin?: string | undefined;
    /** The event streams the routes open; the caller closes them on shutdown. A new set by default. */
    events?: GameEvents;
}

export function createApp(host: GameHost, options: AppOptions = {}): Express {
    const app = express();
    app.disable("x-powered-by");
    // The views tag themselves with the game revision (gameRouter.ts): no tag made by hashing each body
    app.set("etag", false);
    // gzip the answers, but not the event streams: compression would hold their events back
    app.use(
        compression({
            filter: (req, res) =>
                !String(res.getHeader("Content-Type")).startsWith("text/event-stream") && compression.filter(req, res),
        }),
    );
    app.use(express.json());
    if (options.clientOrigin) {
        app.use(cors({ origin: options.clientOrigin }));
    }

    app.get("/health", (_req, res) => {
        res.json({ status: "ok" });
    });

    app.use("/game", createGameRouter(host, options.events ?? new GameEvents()));

    app.use((req, res) => {
        sendError(res, StatusCodes.NOT_FOUND, "Not found", "No route matches", req.url);
    });

    const errorHandler: ErrorRequestHandler = (err: unknown, req, res, _next) => {
        if (err instanceof HttpError) {
            sendError(res, err.status, err.title, err.message, req.url);
        } else if (err instanceof GameRuleError) {
            sendError(res, StatusCodes.BAD_REQUEST, "Order refused", err.message, req.url);
        } else if (err instanceof SyntaxError && "body" in err) {
            sendError(res, StatusCodes.BAD_REQUEST, "Invalid JSON", err.message, req.url);
        } else {
            logger.error("%s %s failed: %s", req.method, req.url, err instanceof Error ? err.stack : err);
            sendError(res, StatusCodes.INTERNAL_SERVER_ERROR, "Internal error", "Unexpected server error", req.url);
        }
    };
    app.use(errorHandler);

    return app;
}
