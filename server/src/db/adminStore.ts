import {
    type AdminAction,
    type AdminTargetKind,
    PAGE_SIZE,
    type ReportedMessage,
    type ReportResolution,
    type ReportStatus,
} from "@skywar/common";
import { type Db, isUniqueViolation, type Queryable } from "./db.ts";
import { type Page, pageOffset, toPage } from "./pages.ts";

/** An account named by a log entry or a report: its id and its name now */
export interface AccountName {
    id: number;
    displayName: string;
}

/** What an admin did */
export interface AdminLogEntry {
    id: number;
    /** null: the npm script */
    admin: AccountName | null;
    action: AdminAction;
    target: { kind: AdminTargetKind; id: number };
    params: Record<string, unknown>;
    createdAt: Date;
}

/** A chat message a player reported */
export interface ChatReportRow {
    id: number;
    gameId: number;
    messageId: number;
    reporter: AccountName;
    reported: AccountName | null;
    reason: string;
    context: ReportedMessage[];
    createdAt: Date;
    resolvedAt: Date | null;
    resolvedBy: AccountName | null;
    resolution: ReportResolution | null;
}

/** The player reported this message already */
export class AlreadyReportedError extends Error {}

/** @returns the account of an id and a name a LEFT JOIN gave, or null when it found none */
function nameOf(id: number | null, displayName: string | null): AccountName | null {
    return id === null || displayName === null ? null : { id, displayName };
}

interface ReportRowSql {
    id: number;
    game_id: number;
    message_id: number;
    reporter_id: number;
    reporter_name: string;
    reported_id: number | null;
    reported_name: string | null;
    reason: string;
    context: ReportedMessage[];
    created_at: Date;
    resolved_at: Date | null;
    resolved_by: number | null;
    resolver_name: string | null;
    resolution: ReportResolution | null;
}

const REPORT_SELECT = `SELECT r.id, r.game_id, r.message_id, r.reporter_id, rp.display_name AS reporter_name,
        r.reported_id, rd.display_name AS reported_name, r.reason, r.context, r.created_at, r.resolved_at,
        r.resolved_by, rs.display_name AS resolver_name, r.resolution
    FROM chat_reports r
    JOIN accounts rp ON rp.id = r.reporter_id
    LEFT JOIN accounts rd ON rd.id = r.reported_id
    LEFT JOIN accounts rs ON rs.id = r.resolved_by`;

function toReport(r: ReportRowSql): ChatReportRow {
    return {
        id: r.id,
        gameId: r.game_id,
        messageId: r.message_id,
        reporter: { id: r.reporter_id, displayName: r.reporter_name },
        reported: nameOf(r.reported_id, r.reported_name),
        reason: r.reason,
        context: r.context,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at,
        resolvedBy: nameOf(r.resolved_by, r.resolver_name),
        resolution: r.resolution,
    };
}

/** The admins' records: what they did (`admin_log`), and the chat reports they review */
export class AdminStore {
    constructor(private readonly db: Db) {}

    /** Write down an admin action @param adminId null: the npm script */
    async record(
        adminId: number | null,
        action: AdminAction,
        target: { kind: AdminTargetKind; id: number },
        params: Record<string, unknown> = {},
        tx?: Queryable,
    ): Promise<void> {
        await (tx ?? this.db).query(
            "INSERT INTO admin_log (admin_id, action, target_kind, target_id, params) VALUES ($1, $2, $3, $4, $5)",
            [adminId, action, target.kind, target.id, JSON.stringify(params)],
        );
    }

    /** @returns a page of the log, the newest first */
    async log(page: number): Promise<Page<AdminLogEntry>> {
        const [count] = await this.db.query<{ n: number }>("SELECT count(*)::integer AS n FROM admin_log");
        const rows = await this.db.query<{
            id: number;
            admin_id: number | null;
            admin_name: string | null;
            action: AdminAction;
            target_kind: AdminTargetKind;
            target_id: number;
            params: Record<string, unknown>;
            created_at: Date;
        }>(
            `SELECT l.id, l.admin_id, a.display_name AS admin_name, l.action, l.target_kind, l.target_id, l.params,
                    l.created_at
             FROM admin_log l LEFT JOIN accounts a ON a.id = l.admin_id
             ORDER BY l.id DESC LIMIT $1 OFFSET $2`,
            [PAGE_SIZE, pageOffset(page)],
        );
        return toPage(
            rows.map((r) => ({
                id: r.id,
                admin: nameOf(r.admin_id, r.admin_name),
                action: r.action,
                target: { kind: r.target_kind, id: r.target_id },
                params: r.params,
                createdAt: r.created_at,
            })),
            page,
            count?.n ?? 0,
        );
    }

    /**
     * Keep a chat message a player reports
     * @param reportedId the account that wrote it, null when it is no account
     * @throws AlreadyReportedError when the player reported it already
     */
    async report(report: {
        gameId: number;
        messageId: number;
        reporterId: number;
        reportedId: number | null;
        reason: string;
        context: ReportedMessage[];
    }): Promise<number> {
        try {
            const [row] = await this.db.query<{ id: number }>(
                `INSERT INTO chat_reports (game_id, message_id, reporter_id, reported_id, reason, context)
                 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
                [
                    report.gameId,
                    report.messageId,
                    report.reporterId,
                    report.reportedId,
                    report.reason,
                    JSON.stringify(report.context),
                ],
            );
            if (!row) throw new Error("INSERT … RETURNING gave no row");
            return row.id;
        } catch (e) {
            if (isUniqueViolation(e)) throw new AlreadyReportedError("This message is reported already");
            throw e;
        }
    }

    /** @returns a page of the reports: the open ones oldest first, the resolved ones the last resolved first */
    async reports(status: ReportStatus, page: number): Promise<Page<ChatReportRow>> {
        const where = status === "open" ? "r.resolved_at IS NULL" : "r.resolved_at IS NOT NULL";
        const order = status === "open" ? "r.id" : "r.resolved_at DESC, r.id DESC";
        const [count] = await this.db.query<{ n: number }>(
            `SELECT count(*)::integer AS n FROM chat_reports r WHERE ${where}`,
        );
        const rows = await this.db.query<ReportRowSql>(
            `${REPORT_SELECT} WHERE ${where} ORDER BY ${order} LIMIT $1 OFFSET $2`,
            [PAGE_SIZE, pageOffset(page)],
        );
        return toPage(rows.map(toReport), page, count?.n ?? 0);
    }

    async reportById(id: number): Promise<ChatReportRow | undefined> {
        const [row] = await this.db.query<ReportRowSql>(`${REPORT_SELECT} WHERE r.id = $1`, [id]);
        return row && toReport(row);
    }

    /** Close a report @returns whether it was open */
    async resolve(id: number, adminId: number, resolution: ReportResolution, tx?: Queryable): Promise<boolean> {
        const rows = await (tx ?? this.db).query(
            `UPDATE chat_reports SET resolved_at = now(), resolved_by = $2, resolution = $3
             WHERE id = $1 AND resolved_at IS NULL RETURNING 1`,
            [id, adminId, resolution],
        );
        return rows.length > 0;
    }

    /** @returns how many open reports there are of the account's messages */
    async openReportsOf(accountId: number): Promise<number> {
        const [row] = await this.db.query<{ n: number }>(
            "SELECT count(*)::integer AS n FROM chat_reports WHERE reported_id = $1 AND resolved_at IS NULL",
            [accountId],
        );
        return row?.n ?? 0;
    }
}
