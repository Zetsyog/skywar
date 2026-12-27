import { type GameCounts, PAGE_SIZE } from "@skywar/common";
import type { Db } from "./db.ts";
import { type Page, pageOffset, toPage } from "./pages.ts";

/** A player as anyone logged in may see them: never their email, identities or sessions */
export interface PlayerSummary {
    id: number;
    displayName: string;
    memberSince: Date;
}

export interface Profile extends PlayerSummary {
    games: GameCounts;
}

interface PlayerRow {
    id: number;
    display_name: string;
    created_at: Date;
}

/** Escape the LIKE wildcards of a text, to match it as it is */
function likePrefix(text: string): string {
    return `${text.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** The players of the instance, as the player search and the profiles show them */
export class PlayerStore {
    constructor(private readonly db: Db) {}

    /** @returns the players whose display name starts with the text, case ignored, by name */
    async search(text: string, page: number): Promise<Page<PlayerSummary>> {
        const prefix = likePrefix(text);
        const rows = await this.db.query<PlayerRow>(
            `SELECT id, display_name, created_at FROM accounts
             WHERE lower(display_name) LIKE $1 ORDER BY lower(display_name) LIMIT $2 OFFSET $3`,
            [prefix, PAGE_SIZE, pageOffset(page)],
        );
        const [count] = await this.db.query<{ n: string }>(
            "SELECT count(*) AS n FROM accounts WHERE lower(display_name) LIKE $1",
            [prefix],
        );
        return toPage(
            rows.map((r) => ({ id: r.id, displayName: r.display_name, memberSince: r.created_at })),
            page,
            Number(count?.n ?? 0),
        );
    }

    /** @returns the player's profile, with the games they played to the end */
    async profile(id: number): Promise<Profile | undefined> {
        const [row] = await this.db.query<{
            id: number;
            display_name: string;
            created_at: Date;
            played: string;
            won: string;
            lost: string;
            gave_up: string;
        }>(
            `SELECT a.id, a.display_name, a.created_at,
                    count(gp.result) AS played,
                    count(*) FILTER (WHERE gp.result = 'won') AS won,
                    count(*) FILTER (WHERE gp.result = 'lost') AS lost,
                    count(*) FILTER (WHERE gp.result = 'gaveUp') AS gave_up
             FROM accounts a LEFT JOIN game_players gp ON gp.account_id = a.id
             WHERE a.id = $1 GROUP BY a.id`,
            [id],
        );
        return (
            row && {
                id: row.id,
                displayName: row.display_name,
                memberSince: row.created_at,
                games: {
                    played: Number(row.played),
                    won: Number(row.won),
                    lost: Number(row.lost),
                    gaveUp: Number(row.gave_up),
                },
            }
        );
    }
}
