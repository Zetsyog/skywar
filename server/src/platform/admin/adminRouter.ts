import { Router } from "express";
import { StatusCodes } from "http-status-codes";
import {
    type AccountRef,
    type AdminAccountDetailInfo,
    type AdminAccountInfo,
    type AdminGameInfo,
    type AdminGameStatus,
    type AdminLogInfo,
    AdminRenameRequestSchema,
    AdminSearchSchema,
    BanRequestSchema,
    type ChatReportInfo,
    GameStatus,
    type MailContent,
    PageQuerySchema,
    ReportStatusSchema,
    ResolveReportRequestSchema,
    WarnRequestSchema,
} from "@skywar/common";
import { type Account, DisplayNameTakenError } from "../../db/accountStore.ts";
import type { AccountName, AdminLogEntry, ChatReportRow } from "../../db/adminStore.ts";
import type { Db } from "../../db/db.ts";
import { type SavedGame, SnapshotUnreadableError } from "../../db/gameStore.ts";
import type { Page } from "../../db/pages.ts";
import type { GameHost } from "../../game/gameHost.ts";
import { getLogger } from "../../logger.ts";
import { HttpError, parseBody, pathId, sendEmptyOk, sendOk, sendPage } from "../../network.ts";
import { RestoreRefusedError } from "../../persistence.ts";
import { type AuthContext, requireSession, sessionMiddleware } from "../auth/sessions.ts";
import { takeOutOfGame } from "../games/departure.ts";
import type { Seats } from "../games/seats.ts";
import { adminSource, requireAdmin } from "./role.ts";

const logger = getLogger("admin");

const DAY_MS = 24 * 60 * 60 * 1000;

/** The games as the admins handle them: saved in the database, restored and deleted with their records */
export interface AdminGames {
    /** @returns a page of the games saved, the newest first */
    list(page: number): Promise<Page<SavedGame>>;
    /** @returns whether the database holds the game */
    isSaved(gameId: number): Promise<boolean>;
    /**
     * Host the game again from its last snapshot
     * @throws SnapshotUnreadableError, RestoreRefusedError, Error "Game pool is full"
     */
    restore(gameId: number): Promise<void>;
    /** Forget the game, hosted and saved @returns the accounts that were in it */
    delete(gameId: number): Promise<number[]>;
}

export interface AdminRouterOptions {
    db: Db;
    host: GameHost;
    seats: Seats;
    games: AdminGames;
    /** What writes the games' lives: a stop answers once its results are written. None by default. */
    lives?: { written(gameId: number): Promise<void> };
}

function ref(account: AccountName): AccountRef {
    return { id: account.id.toString(), displayName: account.displayName };
}

const STATUSES: Readonly<Record<GameStatus, AdminGameStatus>> = {
    [GameStatus.INSTALL]: "install",
    [GameStatus.WAIT]: "waiting",
    [GameStatus.PLAY]: "playing",
    [GameStatus.END]: "ended",
};

function logResource(entry: AdminLogEntry): AdminLogInfo {
    return {
        type: "admin-log",
        id: entry.id.toString(),
        attributes: {
            admin: entry.admin && ref(entry.admin),
            action: entry.action,
            target: entry.target,
            params: entry.params,
            createdAt: entry.createdAt.toISOString(),
        },
    };
}

function reportResource(report: ChatReportRow): ChatReportInfo {
    return {
        type: "chat-reports",
        id: report.id.toString(),
        attributes: {
            gameId: report.gameId,
            messageId: report.messageId,
            reporter: ref(report.reporter),
            reported: report.reported && ref(report.reported),
            reason: report.reason,
            context: report.context,
            createdAt: report.createdAt.toISOString(),
            resolvedAt: report.resolvedAt?.toISOString() ?? null,
            resolvedBy: report.resolvedBy && ref(report.resolvedBy),
            resolution: report.resolution,
        },
    };
}

/**
 * The `/admin` routes, for the admins of the instance only: the accounts (ban, unban, rename, warn), the games
 * (stop, delete, restore), the chat reports, and the log every action is written to
 */
export function createAdminRouter(ctx: AuthContext, options: AdminRouterOptions): Router {
    const { db, host, seats, games } = options;
    const router = Router();
    router.use(sessionMiddleware(ctx), requireAdmin(ctx));

    async function accountOf(raw: string | undefined): Promise<Account> {
        const account = await ctx.accounts.byId(pathId(raw, "Account"));
        if (!account) throw new HttpError(StatusCodes.NOT_FOUND, "Account not found", "No account has this id");
        return account;
    }

    async function accountResource(account: Account): Promise<AdminAccountInfo> {
        const [admin, currentGame] = await Promise.all([
            adminSource(ctx, account),
            ctx.gamePlayers.current(account.id),
        ]);
        return {
            type: "admin-accounts",
            id: account.id.toString(),
            attributes: {
                displayName: account.displayName,
                email: account.email,
                createdAt: account.createdAt.toISOString(),
                admin,
                ban: account.ban && {
                    at: account.ban.at.toISOString(),
                    until: account.ban.until?.toISOString() ?? null,
                    reason: account.ban.reason,
                },
                currentGame,
            },
        };
    }

    async function gameResource(game: SavedGame): Promise<AdminGameInfo> {
        const hosted = host.has(game.id);
        const players = await ctx.gamePlayers.players(game.id);
        return {
            type: "admin-games",
            id: game.id.toString(),
            attributes: {
                status: STATUSES[hosted ? host.status(game.id) : game.status],
                hosted,
                devGame: game.devGame,
                tick: game.tick,
                createdAt: game.createdAt.toISOString(),
                savedAt: game.savedAt.toISOString(),
                players: players.map((p) => ({
                    accountId: p.accountId.toString(),
                    displayName: p.displayName,
                    playerId: p.playerId,
                })),
            },
        };
    }

    /** Mail every account of the list */
    async function mailAll(accountIds: Iterable<number>, content: MailContent) {
        for (const accountId of accountIds) await ctx.mail.send(accountId, content);
    }

    // --- accounts

    // ?q= a name's start, an id or an email; ?page=
    router.get("/accounts", async (req, res) => {
        const found = await ctx.accounts.search(
            AdminSearchSchema.parse(req.query.q),
            PageQuerySchema.parse(req.query.page),
        );
        sendPage(res, await Promise.all(found.rows.map(accountResource)), found.meta);
    });

    router.get("/accounts/:id", async (req, res) => {
        const account = await accountOf(req.params.id);
        const [base, identities, sessions, gameCount, openReports] = await Promise.all([
            accountResource(account),
            ctx.accounts.identities(account.id),
            ctx.sessions.list(account.id),
            ctx.gamePlayers.count(account.id),
            ctx.admin.openReportsOf(account.id),
        ]);
        const detail: AdminAccountDetailInfo = {
            ...base,
            attributes: {
                ...base.attributes,
                identities: identities.map((i) => ({ provider: i.provider, name: i.name })),
                sessions: sessions.length,
                games: gameCount,
                openReports,
            },
        };
        sendOk(res, detail);
    });

    // ban: logged out everywhere, no login, out of its game as if it gave up
    router.post("/accounts/:id/ban", async (req, res) => {
        const { account: admin } = requireSession(res);
        const target = await accountOf(req.params.id);
        const { reason, days } = parseBody(BanRequestSchema, req.body);
        if (target.id === admin.id) {
            throw new HttpError(StatusCodes.BAD_REQUEST, "Not yourself", "An admin cannot ban their own account");
        }
        if ((await adminSource(ctx, target)) !== null) {
            throw new HttpError(StatusCodes.CONFLICT, "An admin", "Take the admin role away before banning");
        }
        const until = days ? new Date(Date.now() + days * DAY_MS) : null;
        await db.transaction(async (tx) => {
            await ctx.accounts.ban(target.id, reason, until, tx);
            await ctx.sessions.revokeAll(target.id, tx);
            await ctx.admin.record(
                admin.id,
                "ban",
                { kind: "account", id: target.id },
                { reason, until: until?.toISOString() ?? null },
                tx,
            );
        });
        logger.info("admin %d bans account %d until %s", admin.id, target.id, until?.toISOString() ?? "lifted");
        try {
            const departure = await takeOutOfGame(ctx, host, seats, target.id, (id) =>
                options.lives ? options.lives.written(id) : Promise.resolve(),
            );
            if (departure) logger.info("account %d banned: %s its game", target.id, departure);
        } catch (e) {
            logger.error("account %d banned, but not out of its game: %s", target.id, e instanceof Error ? e.stack : e);
        }
        sendOk(res, await accountResource((await ctx.accounts.byId(target.id)) ?? target));
    });

    router.delete("/accounts/:id/ban", async (req, res) => {
        const { account: admin } = requireSession(res);
        const target = await accountOf(req.params.id);
        const lifted = await db.transaction(async (tx) => {
            if (!(await ctx.accounts.unban(target.id, tx))) return false;
            await ctx.admin.record(admin.id, "unban", { kind: "account", id: target.id }, {}, tx);
            return true;
        });
        if (!lifted) throw new HttpError(StatusCodes.NOT_FOUND, "Not banned", "This account is not banned");
        await ctx.mail.send(target.id, { kind: "banLifted", params: {} });
        logger.info("admin %d lifts the ban of account %d", admin.id, target.id);
        sendOk(res, await accountResource((await ctx.accounts.byId(target.id)) ?? target));
    });

    // force a new display name
    router.patch("/accounts/:id", async (req, res) => {
        const { account: admin } = requireSession(res);
        const target = await accountOf(req.params.id);
        const { displayName } = parseBody(AdminRenameRequestSchema, req.body);
        let renamed: Account | undefined;
        try {
            renamed = await db.transaction(async (tx) => {
                const account = await ctx.accounts.rename(target.id, displayName, tx);
                const params = { from: target.displayName, to: displayName };
                await ctx.admin.record(admin.id, "rename", { kind: "account", id: target.id }, params, tx);
                return account;
            });
        } catch (e) {
            if (e instanceof DisplayNameTakenError) throw new HttpError(StatusCodes.CONFLICT, "Name taken", e.message);
            throw e;
        }
        if (!renamed) throw new Error(`account ${target.id.toString()} vanished while renamed`);
        await ctx.mail.send(target.id, {
            kind: "renamedByAdmin",
            params: { from: target.displayName, to: renamed.displayName },
        });
        logger.info("admin %d renames account %d to %s", admin.id, target.id, renamed.displayName);
        sendOk(res, await accountResource(renamed));
    });

    // a warning, by mail
    router.post("/accounts/:id/warn", async (req, res) => {
        const { account: admin } = requireSession(res);
        const target = await accountOf(req.params.id);
        const { text } = parseBody(WarnRequestSchema, req.body);
        await db.transaction(async (tx) => {
            await ctx.mail.send(target.id, { kind: "adminWarning", params: { text } }, tx);
            await ctx.admin.record(admin.id, "warn", { kind: "account", id: target.id }, { text }, tx);
        });
        sendEmptyOk(res);
    });

    // --- games

    router.get("/games", async (req, res) => {
        const found = await games.list(PageQuerySchema.parse(req.query.page));
        sendPage(res, await Promise.all(found.rows.map(gameResource)), found.meta);
    });

    // end a game now: a running one with its results, a waiting one as cancelled
    router.post("/games/:gid/stop", async (req, res) => {
        const { account: admin } = requireSession(res);
        const gameId = pathId(req.params.gid, "Game");
        if (!host.has(gameId)) {
            throw new HttpError(StatusCodes.NOT_FOUND, "Game not hosted", "This server runs no game with this id");
        }
        // A cancel takes the players out of game_players: tell them who they were first
        const accounts = [...(await ctx.gamePlayers.accountsOf(gameId)).values()];
        host.end(gameId);
        await options.lives?.written(gameId);
        await ctx.admin.record(admin.id, "stopGame", { kind: "game", id: gameId });
        await mailAll(accounts, { kind: "gameStopped", params: { gameId } });
        logger.info("admin %d stops game %d", admin.id, gameId);
        sendEmptyOk(res);
    });

    // forget a game, hosted and saved, with its chat, fights and players
    router.delete("/games/:gid", async (req, res) => {
        const { account: admin } = requireSession(res);
        const gameId = pathId(req.params.gid, "Game");
        if (!host.has(gameId) && !(await games.isSaved(gameId))) {
            throw new HttpError(StatusCodes.NOT_FOUND, "Game not found", "No game has this id");
        }
        const accounts = await games.delete(gameId);
        seats.forgetGame(gameId);
        await ctx.admin.record(admin.id, "deleteGame", { kind: "game", id: gameId });
        await mailAll(accounts, { kind: "gameDeleted", params: { gameId } });
        logger.info("admin %d deletes game %d", admin.id, gameId);
        sendEmptyOk(res);
    });

    // host a game again from its last snapshot
    router.post("/games/:gid/restore", async (req, res) => {
        const { account: admin } = requireSession(res);
        const gameId = pathId(req.params.gid, "Game");
        try {
            await games.restore(gameId);
        } catch (e) {
            if (e instanceof SnapshotUnreadableError)
                throw new HttpError(StatusCodes.NOT_FOUND, "No snapshot", e.message);
            if (e instanceof RestoreRefusedError) throw new HttpError(StatusCodes.CONFLICT, "Game ended", e.message);
            if (e instanceof Error && e.message === "Game pool is full") {
                throw new HttpError(StatusCodes.SERVICE_UNAVAILABLE, "Too many games", "The server hosts all it can");
            }
            throw e;
        }
        seats.forgetGame(gameId);
        await ctx.admin.record(admin.id, "restoreGame", { kind: "game", id: gameId });
        logger.info("admin %d restores game %d", admin.id, gameId);
        sendEmptyOk(res);
    });

    // --- chat reports

    // ?status=open|resolved, ?page=
    router.get("/reports", async (req, res) => {
        const found = await ctx.admin.reports(
            ReportStatusSchema.parse(req.query.status),
            PageQuerySchema.parse(req.query.page),
        );
        sendPage(res, found.rows.map(reportResource), found.meta);
    });

    router.post("/reports/:id/resolve", async (req, res) => {
        const { account: admin } = requireSession(res);
        const id = pathId(req.params.id, "Report");
        const { resolution } = parseBody(ResolveReportRequestSchema, req.body);
        const resolved = await db.transaction(async (tx) => {
            if (!(await ctx.admin.resolve(id, admin.id, resolution, tx))) return false;
            await ctx.admin.record(admin.id, "resolveReport", { kind: "report", id }, { resolution }, tx);
            return true;
        });
        if (!resolved) {
            const exists = await ctx.admin.reportById(id);
            if (!exists) throw new HttpError(StatusCodes.NOT_FOUND, "Report not found", "No report has this id");
            throw new HttpError(StatusCodes.CONFLICT, "Already resolved", "Another admin resolved this report");
        }
        const report = await ctx.admin.reportById(id);
        if (!report) throw new Error(`report ${id.toString()} vanished while resolved`);
        sendOk(res, reportResource(report));
    });

    // --- the log

    router.get("/log", async (req, res) => {
        const page = await ctx.admin.log(PageQuerySchema.parse(req.query.page));
        sendPage(res, page.rows.map(logResource), page.meta);
    });

    return router;
}
