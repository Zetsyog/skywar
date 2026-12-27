import compression from "compression";
import cors from "cors";
import express, { type ErrorRequestHandler, type Express } from "express";
import { StatusCodes } from "http-status-codes";
import { GameRuleError } from "@skywar/engine";
import { GameEvents } from "./game/events.ts";
import type { GameHost } from "./game/gameHost.ts";
import { createGameRouter } from "./game/gameRouter.ts";
import { getLogger } from "./logger.ts";
import { HttpError, sendError } from "./network.ts";
import { createMeRouter } from "./platform/accounts/meRouter.ts";
import { type AuthOptions, createAuthRouter } from "./platform/auth/authRouter.ts";
import { originCheck } from "./platform/auth/origin.ts";
import type { AuthContext } from "./platform/auth/sessions.ts";
import { createMailRouter } from "./platform/mail/mailRouter.ts";
import { createPlayersRouter } from "./platform/players/playersRouter.ts";
import { createResultsRouter } from "./platform/results/resultsRouter.ts";

const logger = getLogger("http");

export interface AppOptions {
    /** Allowed CORS origin. Undefined disables CORS headers (same-origin only). */
    clientOrigin?: string | undefined;
    /** The event streams the routes open; the caller closes them on shutdown. A new set by default. */
    events?: GameEvents;
    /**
     * The accounts: the /auth, /me, /players, /results and /mail routes, mounted only when given (the game routes and their tests need none).
     * Its publicUrl is also an origin allowed to change things.
     */
    accounts?: { context: AuthContext; auth: AuthOptions };
    /** Take the client's address from X-Forwarded-For: the server is behind a reverse proxy */
    trustProxy?: boolean;
}

export function createApp(host: GameHost, options: AppOptions = {}): Express {
    const app = express();
    app.disable("x-powered-by");
    // The views tag themselves with the game revision (gameRouter.ts): no tag made by hashing each body
    app.set("etag", false);
    // gzip the answers, the event streams too (they flush after each message)
    app.use(compression());
    app.set("trust proxy", options.trustProxy ?? false);
    app.use(express.json());
    if (options.clientOrigin) {
        app.use(cors({ origin: options.clientOrigin }));
    }
    // CSRF: a browser page of another site cannot change anything
    app.use(originCheck([options.accounts?.context.publicUrl, options.clientOrigin].filter((o) => o !== undefined)));

    app.get("/health", (_req, res) => {
        res.json({ status: "ok" });
    });

    if (options.accounts) {
        app.use("/auth", createAuthRouter(options.accounts.context, options.accounts.auth));
        app.use("/me", createMeRouter(options.accounts.context));
        app.use("/players", createPlayersRouter(options.accounts.context));
        app.use("/results", createResultsRouter(options.accounts.context));
        app.use("/mail", createMailRouter(options.accounts.context));
    }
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
