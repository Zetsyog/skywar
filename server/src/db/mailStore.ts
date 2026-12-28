import { type MailContent, PAGE_SIZE } from "@skywar/common";
import type { Db, Queryable } from "./db.ts";
import { type Page, pageOffset, toPage } from "./pages.ts";

/** How long a mail is kept */
export const MAIL_DAYS = 90;

/** A message of the instance to an account */
export type Mail = MailContent & {
    id: number;
    accountId: number;
    createdAt: Date;
    readAt: Date | null;
};

interface MailRow {
    id: number;
    account_id: number;
    kind: MailContent["kind"];
    params: MailContent["params"];
    created_at: Date;
    read_at: Date | null;
}

function toMail(row: MailRow): Mail {
    // The kind and its parameters were written together, by send
    const content = { kind: row.kind, params: row.params } as MailContent;
    return { ...content, id: row.id, accountId: row.account_id, createdAt: row.created_at, readAt: row.read_at };
}

const COLUMNS = "id, account_id, kind, params, created_at, read_at";

/** The mail of the accounts: written on game and account events, read on the mail page */
export class MailStore {
    constructor(private readonly db: Db) {}

    async send(accountId: number, content: MailContent, tx?: Queryable): Promise<void> {
        await (tx ?? this.db).query("INSERT INTO mail (account_id, kind, params) VALUES ($1, $2, $3)", [
            accountId,
            content.kind,
            JSON.stringify(content.params),
        ]);
    }

    /** @returns the account's mail, the newest first */
    async list(accountId: number, page: number): Promise<Page<Mail>> {
        const rows = await this.db.query<MailRow>(
            `SELECT ${COLUMNS} FROM mail WHERE account_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
            [accountId, PAGE_SIZE, pageOffset(page)],
        );
        const [count] = await this.db.query<{ n: string }>("SELECT count(*) AS n FROM mail WHERE account_id = $1", [
            accountId,
        ]);
        return toPage(rows.map(toMail), page, Number(count?.n ?? 0));
    }

    /** @returns the account's mail of that id, if it has one */
    async get(accountId: number, id: number): Promise<Mail | undefined> {
        const [row] = await this.db.query<MailRow>(`SELECT ${COLUMNS} FROM mail WHERE account_id = $1 AND id = $2`, [
            accountId,
            id,
        ]);
        return row && toMail(row);
    }

    async unreadCount(accountId: number): Promise<number> {
        const [row] = await this.db.query<{ n: string }>(
            "SELECT count(*) AS n FROM mail WHERE account_id = $1 AND read_at IS NULL",
            [accountId],
        );
        return Number(row?.n ?? 0);
    }

    /** Mark the mail read, once: it keeps the time it was first read @returns the mail, if the account has it */
    async markRead(accountId: number, id: number): Promise<Mail | undefined> {
        const [row] = await this.db.query<MailRow>(
            `UPDATE mail SET read_at = coalesce(read_at, now()) WHERE account_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
            [accountId, id],
        );
        return row && toMail(row);
    }

    /** Mark all the account's unread mail read */
    async markAllRead(accountId: number): Promise<void> {
        await this.db.query("UPDATE mail SET read_at = now() WHERE account_id = $1 AND read_at IS NULL", [accountId]);
    }

    /** Delete all the account's mail */
    async deleteAll(accountId: number): Promise<void> {
        await this.db.query("DELETE FROM mail WHERE account_id = $1", [accountId]);
    }

    /** @returns whether the account had the mail */
    async delete(accountId: number, id: number): Promise<boolean> {
        const rows = await this.db.query("DELETE FROM mail WHERE account_id = $1 AND id = $2 RETURNING id", [
            accountId,
            id,
        ]);
        return rows.length > 0;
    }

    /** Forget the mail older than MAIL_DAYS @returns how many */
    async purge(): Promise<number> {
        const rows = await this.db.query(
            `DELETE FROM mail WHERE created_at < now() - make_interval(days => $1) RETURNING id`,
            [MAIL_DAYS],
        );
        return rows.length;
    }
}
