import compression from "compression";
import cors from "cors";
import express, { type ErrorRequestHandler, type Express } from "express";
import { StatusCodes } from "http-status-codes";
import type { GameSpeed } from "@skywar/common";
import { GameRuleError } from "@skywar/engine";
import type { Db } from "./db/db.ts";
import { GameEvents } from "./game/events.ts";
import type { GameHost } from "./game/gameHost.ts";
import { createGameRouter } from "./game/gameRouter.ts";
import { getLogger } from "./logger.ts";
import { HttpError, sendError } from "./network.ts";
import { createMeRouter } from "./platform/accounts/meRouter.ts";
import { type AdminGames, createAdminRouter } from "./platform/admin/adminRouter.ts";
import { reportChat } from "./platform/admin/reports.ts";
import { type AuthOptions, createAuthRouter } from "./platform/auth/authRouter.ts";
import { originCheck } from "./platform/auth/origin.ts";
import { type AuthContext, sessionMiddleware, sessionOf } from "./platform/auth/sessions.ts";
import { createGamesRouter } from "./platform/games/gamesRouter.ts";
import { Seats } from "./platform/games/seats.ts";
import { createMailRouter } from "./platform/mail/mailRouter.ts";
import { createPlayersRouter } from "./platform/players/playersRouter.ts";
import type { GameLives } from "./platform/results/results.ts";
import { createResultsRouter } from "./platform/results/resultsRouter.ts";
import { serveApps } from "./static.ts";

const logger = getLogger("http");

export interface AppOptions {
    /** Allowed CORS origin. Undefined disables CORS headers (same-origin only). */
    clientOrigin?: string | undefined;
    /** Also accept the pages of the local network as the site (a phone on the Wi-Fi): development only */
    allowLocalNetwork?: boolean | undefined;
    /** The event streams the routes open; the caller closes them on shutdown. A new set by default. */
    events?: GameEvents;
    /**
     * The accounts: the /auth, /me, /players, /results, /mail and /games routes, mounted only when given (the game
     * routes and their tests need none), and the players of the games but the dev games. Its publicUrl is also an
     * origin allowed to change things.
     */
    accounts?: {
        context: AuthContext;
        auth: AuthOptions;
        /** The database of the stores, for the admin actions' transactions */
        db: Db;
        /** The games as the admin page handles them */
        adminGames: AdminGames;
        /** Who plays which game; shared with the end-of-game hook. One of its own by default. */
        seats?: Seats;
        /** What writes the games' lives: the game browser's routes wait for it. None by default. */
        lives?: GameLives;
        /** The speeds a game may be created with; all of them by default */
        speeds?: readonly GameSpeed[];
        /** Minutes a player has to choose a start island, for the game browser to say; 0, the default, for no limit */
        settleMinutes?: number;
    };
    /**
     * The built apps (`web/` and `client/`, see serveApps): served at / and /play/, and the API under /api. Without
     * it, the API is at /.
     */
    staticDir?: string | undefined;
    /** Reverse proxies in front: the client's address is that far back in X-Forwarded-For. 0 by default. */
    trustProxy?: number;
}

export function createApp(host: GameHost, options: AppOptions = {}): Express {
    const app = express();
    app.disable("x-powered-by");
    // The views tag themselves with the game revision (gameRouter.ts): no tag made by hashing each body
    app.set("etag", false);
    // gzip the answers, the event streams too (they flush after each message)
    app.use(compression());
    app.set("trust proxy", options.trustProxy ?? 0);
    app.use(express.json());
    if (options.clientOrigin) {
        app.use(cors({ origin: options.clientOrigin }));
    }
    // CSRF: a browser page of another site cannot change anything
    app.use(
        originCheck(
            [options.accounts?.context.publicUrl, options.clientOrigin].filter((o) => o !== undefined),
            options.allowLocalNetwork,
        ),
    );

    // The API's routes; at /api when the server serves the apps too
    const api = express.Router();
    api.get("/health", (_req, res) => {
        res.json({ status: "ok" });
    });

    const { accounts } = options;
    const seats = accounts && (accounts.seats ?? new Seats(accounts.context.gamePlayers));
    if (accounts && seats) {
        const ctx = accounts.context;
        api.use("/auth", createAuthRouter(ctx, accounts.auth));
        api.use("/me", createMeRouter(ctx));
        api.use("/players", createPlayersRouter(ctx));
        api.use("/results", createResultsRouter(ctx));
        api.use("/mail", createMailRouter(ctx));
        api.use(
            "/admin",
            createAdminRouter(ctx, {
                db: accounts.db,
                host,
                seats,
                games: accounts.adminGames,
                ...(accounts.lives && { lives: accounts.lives }),
            }),
        );
        api.use(
            "/games",
            createGamesRouter(ctx, {
                host,
                seats,
                ...(accounts.speeds && { speeds: accounts.speeds }),
                settleMinutes: accounts.settleMinutes ?? 0,
                ...(accounts.lives && { lives: accounts.lives }),
            }),
        );
    }
    api.use(
        "/game",
        createGameRouter(host, options.events ?? new GameEvents(), {
            ...(accounts &&
                seats && {
                    seats: {
                        session: sessionMiddleware(accounts.context),
                        accountOf: (res) => sessionOf(res)?.account.id,
                        playerOf: (gameId, accountId) => seats.playerOf(gameId, accountId),
                        written: (gameId) => accounts.lives?.written(gameId) ?? Promise.resolve(),
                        report: (report) => reportChat(accounts.context, report),
                    },
                }),
        }),
    );

    api.use((req, res) => {
        sendError(res, StatusCodes.NOT_FOUND, "Not found", "No route matches", req.url);
    });

    if (options.staticDir) {
        app.use("/api", api);
        app.use(serveApps(options.staticDir));
    } else {
        app.use(api);
    }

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
