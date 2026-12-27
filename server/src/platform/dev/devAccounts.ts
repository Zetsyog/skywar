import { type GameResult, type MailContent, type PlayerStats, Race } from "@skywar/common";
import type { Account } from "../../db/accountStore.ts";
import { DisplayNameTakenError } from "../../db/accountStore.ts";
import type { Db } from "../../db/db.ts";
import { getLogger } from "../../logger.ts";
import type { AuthContext } from "../auth/sessions.ts";

const logger = getLogger("dev");

/** The other players of the made-up games: dev accounts, so one can log in as them too */
const OPPONENTS = ["Aldebaran", "Brumaire", "Calypso", "Dorado", "Eris", "Fenrir", "Hesper", "Zephyr"];

/** Made-up games get ids from here, far above the real games', so a real game never meets one */
export const FAKE_GAME_BASE = 1_000_000;

const FAKE_GAMES = 12;
const DAY_MS = 24 * 60 * 60 * 1000;
/** The made-up past spans this many days: less than MAIL_DAYS, so the purge keeps its mail */
const PAST_DAYS = 60;

/** A small seeded generator, so an account gets the same past on every database */
function generator(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** @returns a shuffled copy of the items (Fisher-Yates) */
function shuffle<T>(items: readonly T[], rand: () => number): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
    }
    return copy;
}

/** @returns the dev accounts of the opponents, created if needed; a name another account took is skipped */
async function opponents(ctx: AuthContext, self: Account): Promise<Account[]> {
    const found: Account[] = [];
    for (const name of OPPONENTS) {
        const profile = { provider: "dev", subject: name.toLowerCase(), name, email: null };
        let account = await ctx.accounts.byIdentity(profile.provider, profile.subject);
        if (!account) {
            try {
                account = await ctx.accounts.create(name, profile);
            } catch (e) {
                if (e instanceof DisplayNameTakenError) continue;
                throw e;
            }
        }
        if (account.id !== self.id) found.push(account);
    }
    return found;
}

/**
 * Give a dev account a past to look at on the site: ended games against other dev accounts (history, results,
 * profile counters), credits, and mail, some of it read. Done once per account: the `devSeed` credits mark it.
 * Only for the dev login, never in production.
 */
export async function seedDevAccount(db: Db, ctx: AuthContext, account: Account): Promise<void> {
    if (await ctx.credits.hasAny(account.id, "devSeed")) return;
    const others = await opponents(ctx, account);
    if (others.length === 0) return;
    const rand = generator(account.id * 7919 + 17);
    const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
    const now = Date.now();

    await db.transaction(async (tx) => {
        const [row] = await tx.query<{ next: number }>(
            "SELECT greatest(coalesce(max(game_id) + 1, 0), $1)::integer AS next FROM game_players",
            [FAKE_GAME_BASE],
        );
        let gameId = row?.next ?? FAKE_GAME_BASE;
        const mail: { content: MailContent; at: Date; read: boolean }[] = [];

        for (let g = 0; g < FAKE_GAMES; g++, gameId++) {
            const joinedAt = new Date(now - ((PAST_DAYS * (FAKE_GAMES - g)) / FAKE_GAMES) * DAY_MS);
            const endedAt = new Date(joinedAt.getTime() + int(2, 4) * DAY_MS);
            const pool = shuffle(others, rand).slice(0, int(1, Math.min(4, others.length)));
            const players = [account, ...pool];
            // the order of the ranks: the account wins about one game in three
            const ranked = shuffle(players, rand);
            const total = players.length;
            for (const [i, player] of ranked.entries()) {
                const rank = i + 1;
                const gaveUp = rank === total && total > 2 && rand() < 0.3;
                const result: GameResult = gaveUp ? "gaveUp" : rank === 1 ? "won" : "lost";
                const stats: PlayerStats = {
                    frags: Math.max(0, int(0, 6) - rank),
                    power: int(200, 1500) * (total - rank + 1),
                    islands: rank === 1 ? int(3, 8) : int(0, 2),
                };
                await tx.query(
                    `INSERT INTO game_players
                         (game_id, account_id, player_id, race, joined_at, rank, result, stats, ended_at)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                    [
                        gameId,
                        player.id,
                        players.indexOf(player),
                        rand() < 0.5 ? Race.RACE0 : Race.RACE1,
                        new Date(joinedAt.getTime() + int(0, 3600) * 1000),
                        rank,
                        result,
                        JSON.stringify(stats),
                        endedAt,
                    ],
                );
                if (player.id !== account.id) continue;
                await ctx.credits.add(account.id, 10, "gamePlayed", { gameId, at: endedAt, tx });
                if (result === "won") await ctx.credits.add(account.id, 25, "gameWon", { gameId, at: endedAt, tx });
                mail.push({
                    content: { kind: "gameEnded", params: { gameId, rank, players: total } },
                    at: endedAt,
                    read: g < FAKE_GAMES - 3,
                });
            }
        }
        await ctx.credits.add(account.id, 500, "devSeed", { tx });

        mail.push(
            {
                content: { kind: "identityLinked", params: { provider: "github" } },
                at: new Date(now - 40 * DAY_MS),
                read: true,
            },
            {
                content: { kind: "identityUnlinked", params: { provider: "github" } },
                at: new Date(now - 20 * DAY_MS),
                read: true,
            },
            {
                content: {
                    kind: "newBrowser",
                    params: { userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0" },
                },
                at: new Date(now - 2 * DAY_MS),
                read: false,
            },
        );
        for (const m of mail) {
            await tx.query(
                "INSERT INTO mail (account_id, kind, params, created_at, read_at) VALUES ($1, $2, $3, $4, $5)",
                [account.id, m.content.kind, JSON.stringify(m.content.params), m.at, m.read ? m.at : null],
            );
        }
    });
    logger.info("dev account %d (%s): fake games, credits and mail added", account.id, account.displayName);
}
