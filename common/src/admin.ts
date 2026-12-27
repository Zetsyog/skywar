import type { ResourceObject } from "ts-json-api";
import { z } from "zod";
import { DisplayNameSchema } from "./accounts.ts";
import type { CurrentGame } from "./site.ts";

/** Longest reason of a ban or a chat report, and longest warning */
export const MAX_ADMIN_TEXT = 500;

/** Longest ban with an end, in days */
export const MAX_BAN_DAYS = 3650;

/** A chat report keeps this many messages before the one reported, and after it, that the reporter could read */
export const REPORT_CONTEXT_BEFORE = 10;
export const REPORT_CONTEXT_AFTER = 5;

const adminText = z.string().trim().min(1).max(MAX_ADMIN_TEXT);

/** A ban of an account: why, since when and until when (null: until an admin lifts it) */
export interface BanInfo {
    /** ISO 8601 */
    at: string;
    until: string | null;
    reason: string;
}

/** Why an account is an admin: the role given by the npm script, or the instance's ADMIN_ACCOUNTS */
export type AdminSource = "role" | "config";

/** `POST /admin/accounts/:id/ban`: the reason, and for how many days (none: until lifted) */
export const BanRequestSchema = z.object({
    reason: adminText,
    days: z.number().int().min(1).max(MAX_BAN_DAYS).nullish(),
});
export type BanRequest = z.infer<typeof BanRequestSchema>;

/** `PATCH /admin/accounts/:id`: the account's new display name */
export const AdminRenameRequestSchema = z.object({ displayName: DisplayNameSchema });
export type AdminRenameRequest = z.infer<typeof AdminRenameRequestSchema>;

/** `POST /admin/accounts/:id/warn`: the warning the account gets by mail */
export const WarnRequestSchema = z.object({ text: adminText });
export type WarnRequest = z.infer<typeof WarnRequestSchema>;

/** `GET /admin/accounts?q=`: a display name's start, an account id, or an email; empty for every account */
export const AdminSearchSchema = z.string().trim().max(200).catch("");

/** `GET /admin/accounts`: an account as the admins see it */
export interface AdminAccountInfo extends ResourceObject {
    type: "admin-accounts";
    id: string;
    attributes: {
        displayName: string;
        email: string | null;
        createdAt: string;
        /** null: not an admin */
        admin: AdminSource | null;
        ban: BanInfo | null;
        currentGame: CurrentGame | null;
    };
}

/** `GET /admin/accounts/:id`: the account, and what the admins may need to judge it */
export interface AdminAccountDetailInfo extends ResourceObject {
    type: "admin-accounts";
    id: string;
    attributes: AdminAccountInfo["attributes"] & {
        /** The providers it logs in with, and its name there */
        identities: { provider: string; name: string }[];
        /** Browsers logged in */
        sessions: number;
        /** Games joined, cancelled ones left out */
        games: number;
        /** Chat reports of its messages, open ones */
        openReports: number;
    };
}

/** Where a game is in its life, as the admins see it */
export type AdminGameStatus = "install" | "waiting" | "playing" | "ended";

/** `GET /admin/games`: a game saved or hosted */
export interface AdminGameInfo extends ResourceObject {
    type: "admin-games";
    id: string;
    attributes: {
        status: AdminGameStatus;
        /** This server hosts it now; else it is only in the database */
        hosted: boolean;
        devGame: boolean;
        tick: number;
        createdAt: string;
        /** null: never saved yet */
        savedAt: string | null;
        /** Its accounts, as they joined */
        players: { accountId: string; displayName: string; playerId: number }[];
    };
}

/** `POST /game/:gid/chat/:id/report`: why the message is reported */
export const ChatReportRequestSchema = z.object({ reason: adminText });
export type ChatReportRequest = z.infer<typeof ChatReportRequestSchema>;

/** A message of a chat report, with its sender's name then */
export interface ReportedMessage {
    id: number;
    /** The sender's player id in the game */
    from: number;
    fromName: string;
    text: string;
    /** ms since the epoch */
    time: number;
}

/** How an admin closed a chat report */
export const REPORT_RESOLUTIONS = ["dismissed", "actioned"] as const;
export type ReportResolution = (typeof REPORT_RESOLUTIONS)[number];

/** `POST /admin/reports/:id/resolve` */
export const ResolveReportRequestSchema = z.object({ resolution: z.enum(REPORT_RESOLUTIONS) });
export type ResolveReportRequest = z.infer<typeof ResolveReportRequestSchema>;

/** `GET /admin/reports?status=`: the reports not dealt with, or those dealt with */
export const ReportStatusSchema = z.enum(["open", "resolved"]).catch("open");
export type ReportStatus = z.infer<typeof ReportStatusSchema>;

/** An account named in the admin pages: its id and its name now */
export interface AccountRef {
    id: string;
    displayName: string;
}

/** `GET /admin/reports`: a chat message a player reported */
export interface ChatReportInfo extends ResourceObject {
    type: "chat-reports";
    id: string;
    attributes: {
        gameId: number;
        messageId: number;
        reporter: AccountRef;
        /** null: the sender is no account (a fake player of a dev game) */
        reported: AccountRef | null;
        reason: string;
        /** The message and the ones around it, oldest first */
        context: ReportedMessage[];
        createdAt: string;
        resolvedAt: string | null;
        resolvedBy: AccountRef | null;
        resolution: ReportResolution | null;
    };
}

/** What the admin log records */
export const ADMIN_ACTIONS = [
    "grantAdmin",
    "revokeAdmin",
    "ban",
    "unban",
    "rename",
    "warn",
    "stopGame",
    "deleteGame",
    "restoreGame",
    "resolveReport",
] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

/** What an admin action was done to */
export type AdminTargetKind = "account" | "game" | "report";

/** `GET /admin/log`: an admin action */
export interface AdminLogInfo extends ResourceObject {
    type: "admin-log";
    id: string;
    attributes: {
        /** null: done by the npm script, on the server */
        admin: AccountRef | null;
        action: AdminAction;
        target: { kind: AdminTargetKind; id: number };
        params: Record<string, unknown>;
        createdAt: string;
    };
}
