import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GameStatus, PAGE_SIZE, PlayerStatus, Race } from "@skywar/common";
import { AlreadyInGameError } from "../src/db/gamePlayerStore.ts";
import type { GameEnd } from "../src/game/gameHost.ts";
import { recordGameEnd } from "../src/platform/results/results.ts";
import { type AccountsServer, Browser, fakeProvider, startAccountsServer } from "./accounts.ts";

let server: AccountsServer;

beforeEach(async () => {
    server = await startAccountsServer({
        providers: [fakeProvider("discord", { alice: { subject: "a-1", name: "Alice", email: null } })],
    });
});

afterEach(async () => {
    await server.close();
});

/** A browser logged in with the dev login, and the id of its account */
async function player(name: string): Promise<{ browser: Browser; id: number }> {
    const browser = new Browser(server.base);
    const answer = await browser.post("/auth/dev", { name });
    return { browser, id: Number((answer.body?.data as { id: string }).id) };
}

/** Write the end of a game of two players, as the host's hook does */
function end(gameId: number, first: number, second: number, secondStatus = PlayerStatus.DEAD): Promise<void> {
    const game: GameEnd = {
        gameId,
        players: [
            { playerId: first, race: Race.RACE0, status: PlayerStatus.ALIVE, frags: 1, power: 500, islands: 4 },
            { playerId: second, race: Race.RACE0, status: secondStatus, frags: 0, power: 200, islands: 0 },
        ],
    };
    return recordGameEnd(server.db, server.context, game);
}

describe("players", () => {
    it("need a session", async () => {
        const anonymous = new Browser(server.base);
        expect((await anonymous.get("/players?q=al")).status).toBe(401);
        expect((await anonymous.get("/players/1")).status).toBe(401);
    });

    it("are found by the start of their name, case ignored, by name", async () => {
        const { browser } = await player("Bob");
        await player("alice");
        await player("Albert");
        await player("Xalan");

        const found = await browser.get("/players?q=AL");
        const names = (found.body?.data as { attributes: { displayName: string } }[]).map(
            (p) => p.attributes.displayName,
        );
        expect(names).toEqual(["Albert", "alice"]);
        expect((found.body as { meta: unknown }).meta).toEqual({ page: 1, pages: 1, total: 2 });
    });

    it("are not found by a search too short, and a wildcard is a letter like the others", async () => {
        const { browser } = await player("Bob");
        await player("Al_x");
        await player("Alex");
        expect((await browser.get("/players?q=a")).status).toBe(400);
        const found = await browser.get("/players?q=al_");
        expect((found.body?.data as unknown[]).length).toBe(1);
    });

    it("come in pages", async () => {
        const { browser } = await player("Pager");
        for (let i = 0; i < PAGE_SIZE + 2; i++) await player(`Pa${i.toString().padStart(2, "0")}`);
        const second = await browser.get("/players?q=pa&page=2");
        expect((second.body?.data as unknown[]).length).toBe(3);
        expect((second.body as { meta: unknown }).meta).toEqual({ page: 2, pages: 2, total: PAGE_SIZE + 3 });
    });

    it("have a profile with the games they played to the end, and nothing private", async () => {
        const { browser } = await player("Bob");
        const alice = await player("Alice");
        await server.context.gamePlayers.join(1, alice.id, 0, Race.RACE0);
        await server.context.gamePlayers.join(1, (await player("Carl")).id, 1, Race.RACE0);
        await end(1, 0, 1);
        await server.context.gamePlayers.join(2, alice.id, 0, Race.RACE0);

        const profile = await browser.get(`/players/${alice.id.toString()}`);
        expect(profile.body?.data).toEqual({
            type: "players",
            id: alice.id.toString(),
            attributes: {
                displayName: "Alice",
                memberSince: expect.any(String) as string,
                games: { played: 1, won: 1, lost: 0, gaveUp: 0 },
            },
        });
        expect((await browser.get("/players/999")).status).toBe(404);
        expect((await browser.get("/players/abc")).status).toBe(404);
    });
});

describe("games of an account", () => {
    it("are one at a time", async () => {
        const { id } = await player("Bob");
        await server.context.gamePlayers.join(1, id, 0, Race.RACE0);
        await expect(server.context.gamePlayers.join(2, id, 0, Race.RACE0)).rejects.toThrow(AlreadyInGameError);
    });

    it("show the current one in the meta of /me, until it ends", async () => {
        const bob = await player("Bob");
        const carl = await player("Carl");
        const meta = async () => ((await bob.browser.get("/me")).body?.data as { meta: unknown }).meta;
        expect(await meta()).toEqual({ unreadMail: 0, unreadSocial: 0, credits: 0, currentGame: null, isAdmin: false });

        await server.context.gamePlayers.join(4, bob.id, 0, Race.RACE0);
        await server.context.gamePlayers.join(4, carl.id, 1, Race.RACE0);
        expect(await meta()).toMatchObject({ currentGame: { id: 4, status: "waiting" } });
        await server.db.query(
            "INSERT INTO games (id, seed, status, state_version, tick, state) VALUES (4, 's', $1, 1, 0, '{}')",
            [GameStatus.PLAY],
        );
        expect(await meta()).toMatchObject({ currentGame: { id: 4, status: "playing" } });

        await end(4, 0, 1);
        expect(await meta()).toEqual({ unreadMail: 1, unreadSocial: 0, credits: 0, currentGame: null, isAdmin: false });
    });

    it("are the player's history, the last first", async () => {
        const bob = await player("Bob");
        const carl = await player("Carl");
        await server.context.gamePlayers.join(1, bob.id, 0, Race.RACE0);
        await server.context.gamePlayers.join(1, carl.id, 1, Race.RACE0);
        await end(1, 1, 0, PlayerStatus.ABANDON);
        await server.context.gamePlayers.join(2, bob.id, 3, Race.RACE0);

        const history = await bob.browser.get("/me/games");
        expect(history.body?.data).toMatchObject([
            { id: "2", attributes: { players: 1, rank: null, result: null, endedAt: null } },
            { id: "1", attributes: { players: 2, rank: 2, result: "gaveUp", race: Race.RACE0 } },
        ]);
    });
});

describe("results", () => {
    it("rank the players with their statistics, and tell each by mail", async () => {
        const bob = await player("Bob");
        const carl = await player("Carl");
        await server.context.gamePlayers.join(7, bob.id, 0, Race.RACE0);
        await server.context.gamePlayers.join(7, carl.id, 1, Race.RACE0);
        await end(7, 1, 0);

        const results = await bob.browser.get("/results/7");
        expect(results.body?.data).toMatchObject({
            type: "results",
            id: "7",
            attributes: {
                running: false,
                players: [
                    { displayName: "Carl", rank: 1, result: "won", stats: { frags: 1, power: 500, islands: 4 } },
                    { displayName: "Bob", rank: 2, result: "lost", stats: { frags: 0, power: 200, islands: 0 } },
                ],
            },
        });
        const mail = await bob.browser.get("/mail");
        expect(mail.body?.data).toMatchObject([
            { attributes: { kind: "gameEnded", params: { gameId: 7, rank: 2, players: 2 }, readAt: null } },
        ]);
    });

    it("say a game goes on, with no rank yet", async () => {
        const bob = await player("Bob");
        await server.context.gamePlayers.join(3, bob.id, 0, Race.RACE0);
        const results = await bob.browser.get("/results/3");
        expect(results.body?.data).toMatchObject({ attributes: { running: true, players: [{ rank: null }] } });
    });

    it("are not found by someone who did not play the game", async () => {
        const bob = await player("Bob");
        const eve = await player("Eve");
        await server.context.gamePlayers.join(3, bob.id, 0, Race.RACE0);
        expect((await eve.browser.get("/results/3")).status).toBe(404);
        expect((await eve.browser.get("/results/404")).status).toBe(404);
    });

    it("skip the players that are no account", async () => {
        const bob = await player("Bob");
        await server.context.gamePlayers.join(5, bob.id, 2, Race.RACE0);
        await end(5, 0, 2);
        const results = await bob.browser.get("/results/5");
        expect(results.body?.data).toMatchObject({ attributes: { players: [{ displayName: "Bob", rank: 2 }] } });
    });
});

describe("mail", () => {
    it("is read once, and deleted, by its account only", async () => {
        const bob = await player("Bob");
        const eve = await player("Eve");
        await server.context.mail.send(bob.id, { kind: "identityLinked", params: { provider: "discord" } });
        const [first] = (await bob.browser.get("/mail")).body?.data as { id: string }[];
        const path = `/mail/${first!.id}`;

        expect((await eve.browser.get(path)).status).toBe(404);
        expect((await eve.browser.request("PATCH", path, {})).status).toBe(404);
        expect((await eve.browser.request("DELETE", path)).status).toBe(404);

        const read = await bob.browser.request("PATCH", path, {});
        const readAt = (read.body?.data as { attributes: { readAt: string } }).attributes.readAt;
        expect(readAt).toEqual(expect.any(String));
        const again = await bob.browser.request("PATCH", path, {});
        expect((again.body?.data as { attributes: { readAt: string } }).attributes.readAt).toBe(readAt);

        expect((await bob.browser.request("DELETE", path)).status).toBe(200);
        expect((await bob.browser.get(path)).status).toBe(404);
    });

    it("is marked all read, and all deleted, for its account only", async () => {
        const bob = await player("Bob");
        const eve = await player("Eve");
        for (const account of [bob, eve]) {
            await server.context.mail.send(account.id, { kind: "identityLinked", params: { provider: "discord" } });
        }
        interface Row {
            attributes: { readAt: string | null };
        }
        expect((await bob.browser.request("PATCH", "/mail", {})).status).toBe(200);
        expect(((await bob.browser.get("/mail")).body?.data as Row[]).map((m) => m.attributes.readAt)).not.toContain(
            null,
        );
        expect(((await eve.browser.get("/mail")).body?.data as Row[])[0]?.attributes.readAt).toBeNull();

        expect((await bob.browser.request("DELETE", "/mail")).status).toBe(200);
        expect((await bob.browser.get("/mail")).body?.data).toEqual([]);
        expect((await eve.browser.get("/mail")).body?.data).toHaveLength(1);
    });

    it("tells a login from a new browser, not from one already logged in", async () => {
        const bob = await player("Bob");
        await new Browser(server.base).post("/auth/dev", { name: "Bob" });
        expect((await bob.browser.get("/mail")).body?.data).toEqual([]);

        await new Browser(server.base, undefined, "Firefox").post("/auth/dev", { name: "Bob" });
        expect((await bob.browser.get("/mail")).body?.data).toMatchObject([
            { attributes: { kind: "newBrowser", params: { userAgent: "Firefox" } } },
        ]);
    });

    it("tells an identity linked and unlinked", async () => {
        const bob = await player("Bob");
        await bob.browser.oauth("discord", "alice", "/auth/link/discord");
        await bob.browser.request("DELETE", "/me/identities/discord/a-1");
        const mail = (await bob.browser.get("/mail")).body?.data as { attributes: { kind: string } }[];
        expect(mail.map((m) => m.attributes.kind)).toEqual(["identityUnlinked", "identityLinked"]);
    });
});
