import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GameStatus, type OpenGameInfo, Race, Tile } from "@skywar/common";
import { removeUnsettled } from "../src/platform/games/settleTimeout.ts";
import { type AccountsServer, Browser, startAccountsServer } from "./accounts.ts";

let server: AccountsServer;

beforeEach(async () => {
    server = await startAccountsServer({}, { poolSize: 5 });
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

const SETTINGS = { players: 2, map: "small", speed: "fast", race: Race.RACE0 };

/** @returns the id of the game the browser creates */
async function create(browser: Browser, settings: object = SETTINGS): Promise<number> {
    const answer = await browser.post("/games", settings);
    expect(answer.status).toBe(200);
    return Number((answer.body?.data as { id: string }).id);
}

async function openGames(browser: Browser): Promise<OpenGameInfo[]> {
    return (await browser.get("/games")).body?.data as OpenGameInfo[];
}

/** Make every island of the game land only, so a townhall fits anywhere */
function flatten(gameId: number) {
    for (const island of server.host.getGame(gameId)?.islands ?? []) {
        island.grid = island.grid.map((col) => col.map(() => Tile.DIRT));
    }
}

/** The mail kinds the account got, newest first */
async function mailKinds(accountId: number): Promise<string[]> {
    return (await server.context.mail.list(accountId, 1)).rows.map((m) => m.kind);
}

describe("the game browser", () => {
    it("needs a session", async () => {
        const anonymous = new Browser(server.base);
        expect((await anonymous.get("/games")).status).toBe(401);
        expect((await anonymous.post("/games", SETTINGS)).status).toBe(401);
    });

    it("creates a game with its settings, and seats its creator in it", async () => {
        const { browser, id } = await player("Ada");
        const gameId = await create(browser);
        const config = server.host.getGame(gameId)?.config;
        expect(config).toMatchObject({ PLAYERS_MAX: 2, MAX_ISLANDS: 2, TICK_DURATION: 20 });
        expect(await openGames(browser)).toEqual([
            {
                type: "open-games",
                id: gameId.toString(),
                attributes: {
                    players: [{ name: "Ada", race: Race.RACE0, settled: false }],
                    playersMax: 2,
                    islands: 5,
                    tickSeconds: 20,
                    createdAt: expect.any(String) as string,
                },
            },
        ]);
        const [open] = await openGames(browser);
        expect(Date.now() - Date.parse(open?.attributes.createdAt ?? "")).toBeLessThan(10_000);
        expect(await server.context.gamePlayers.current(id)).toEqual({
            id: gameId,
            status: "waiting",
            creator: true,
        });
    });

    it("refuses settings out of bounds", async () => {
        const { browser } = await player("Ada");
        expect((await browser.post("/games", { ...SETTINGS, players: 9 })).status).toBe(400);
        expect((await browser.post("/games", { ...SETTINGS, map: "huge" })).status).toBe(400);
        expect((await browser.post("/games", { ...SETTINGS, speed: "slow" })).status).toBe(400);
    });

    it("offers every speed by default, ultra fast with its 3 s tick", async () => {
        const { browser } = await player("Ada");
        expect((await browser.get("/games")).body?.meta).toEqual({
            speeds: ["normal", "fast", "ultrafast"],
            settleMinutes: 0,
        });
        const gameId = await create(browser, { ...SETTINGS, speed: "ultrafast" });
        expect(server.host.getGame(gameId)?.config.TICK_DURATION).toBe(3);
    });

    it("drops the game when its creator cannot join it", async () => {
        const { browser } = await player("Ada");
        expect((await browser.post("/games", { ...SETTINGS, race: Race.RACE1 })).status).toBe(400);
        expect(server.host.gameIds()).toEqual([]);
    });

    it("joins a game, tells the players in it, and refuses a second game", async () => {
        const ada = await player("Ada");
        const bob = await player("Bob");
        const gameId = await create(ada.browser, { ...SETTINGS, players: 3 });
        expect((await bob.browser.post(`/games/${gameId.toString()}/join`, { race: Race.RACE0 })).status).toBe(200);
        expect((await openGames(bob.browser))[0]?.attributes.players.map((p) => p.name)).toEqual(["Ada", "Bob"]);
        expect(await mailKinds(ada.id)).toEqual(["gameJoined"]);
        expect(await mailKinds(bob.id)).toEqual([]);
        expect((await bob.browser.post("/games", SETTINGS)).status).toBe(409);
        const other = await create((await player("Cid")).browser);
        expect((await bob.browser.post(`/games/${other.toString()}/join`, { race: Race.RACE0 })).status).toBe(409);
    });

    it("lets a player leave before the start, and join another game", async () => {
        const ada = await player("Ada");
        const bob = await player("Bob");
        const gameId = await create(ada.browser, { ...SETTINGS, players: 3 });
        await bob.browser.post(`/games/${gameId.toString()}/join`, { race: Race.RACE0 });
        expect((await bob.browser.post(`/games/${gameId.toString()}/leave`)).status).toBe(200);
        expect(await server.context.gamePlayers.current(bob.id)).toBeNull();
        expect((await openGames(bob.browser))[0]?.attributes.players).toHaveLength(1);
        expect((await ada.browser.post(`/games/${gameId.toString()}/leave`)).status).toBe(400);
        expect((await bob.browser.get(`/game/${gameId.toString()}/chat`)).status).toBe(403);
        await create(bob.browser);
    });

    it("lets the creator cancel the game: its players are out of it, and told", async () => {
        const ada = await player("Ada");
        const bob = await player("Bob");
        const gameId = await create(ada.browser);
        await bob.browser.post(`/games/${gameId.toString()}/join`, { race: Race.RACE0 });
        expect((await bob.browser.post(`/games/${gameId.toString()}/cancel`)).status).toBe(400);
        expect((await ada.browser.post(`/games/${gameId.toString()}/cancel`)).status).toBe(200);
        expect(await openGames(ada.browser)).toEqual([]);
        expect(await server.context.gamePlayers.current(ada.id)).toBeNull();
        expect(await server.context.gamePlayers.players(gameId)).toEqual([]);
        expect(await mailKinds(bob.id)).toEqual(["gameCancelled"]);
        expect((await ada.browser.get(`/game/${gameId.toString()}/chat`)).status).toBe(403);
    });

    it("lets the creator start early once every player settled, and tells them", async () => {
        const ada = await player("Ada");
        const bob = await player("Bob");
        const gameId = await create(ada.browser, { ...SETTINGS, players: 4 });
        flatten(gameId);
        await bob.browser.post(`/games/${gameId.toString()}/join`, { race: Race.RACE0 });
        const path = `/game/${gameId.toString()}`;
        expect((await ada.browser.post(`${path}/settle`, { islandId: 0, x: 12, y: 12 })).status).toBe(200);
        expect((await ada.browser.post(`/games/${gameId.toString()}/start`)).status).toBe(400);
        expect((await bob.browser.post(`${path}/settle`, { islandId: 1, x: 12, y: 12 })).status).toBe(200);
        expect((await bob.browser.post(`/games/${gameId.toString()}/start`)).status).toBe(400);
        expect((await ada.browser.post(`/games/${gameId.toString()}/start`)).status).toBe(200);
        expect(server.host.status(gameId)).toBe(GameStatus.PLAY);
        expect(await mailKinds(bob.id)).toEqual(["gameStarted"]);
        expect(await server.context.gamePlayers.current(bob.id)).toMatchObject({ status: "waiting" });
        expect(await openGames(ada.browser)).toEqual([]);
    });

    it("answers 404 for a game it does not know", async () => {
        const { browser } = await player("Ada");
        expect((await browser.post("/games/99/join", { race: Race.RACE0 })).status).toBe(404);
    });
});

/** Take a start island, on an island `flatten` made land only */
async function settle(browser: Browser, gameId: number, islandId: number) {
    const answer = await browser.post(`/game/${gameId.toString()}/settle`, { islandId, x: 12, y: 12 });
    expect(answer.status).toBe(200);
}

async function join(browser: Browser, gameId: number) {
    expect((await browser.post(`/games/${gameId.toString()}/join`, { race: Race.RACE0 })).status).toBe(200);
}

/** A game of these players, the first its creator, started when the last one took their island */
async function startedGame(players: { browser: Browser }[]): Promise<number> {
    const [creator, ...others] = players;
    if (!creator) throw new Error("a game needs a creator");
    const gameId = await create(creator.browser, { ...SETTINGS, players: players.length });
    flatten(gameId);
    for (const { browser } of others) await join(browser, gameId);
    for (const [i, { browser }] of players.entries()) await settle(browser, gameId, i);
    expect(server.host.status(gameId)).toBe(GameStatus.PLAY);
    await server.lives.written(gameId);
    return gameId;
}

describe("a game that starts", () => {
    it("tells every player once, when the last one took their island", async () => {
        const ada = await player("Ada");
        const bob = await player("Bob");
        await startedGame([ada, bob]);
        expect(await mailKinds(ada.id)).toEqual(["gameStarted", "gameJoined"]);
        expect(await mailKinds(bob.id)).toEqual(["gameStarted"]);
    });
});

describe("the time to choose a start island", () => {
    const MINUTE = 60_000;

    /** Sweep as if that many minutes went by, on a server started long ago unless told */
    async function after(minutes: number, options: { minutes?: number; serverStart?: number } = {}) {
        const now = Date.now() + minutes * MINUTE;
        await removeUnsettled(server.context, server.host, server.seats, {
            minutes: 30,
            serverStart: 0,
            now,
            ...options,
        });
        for (const id of server.host.gameIds()) await server.lives.written(id);
    }

    it("frees the seat of a player who chose none, and tells them", async () => {
        const ada = await player("Ada");
        const bob = await player("Bob");
        const gameId = await create(ada.browser);
        flatten(gameId);
        await settle(ada.browser, gameId, 0);
        await join(bob.browser, gameId);
        await after(29);
        expect(await server.context.gamePlayers.current(bob.id)).not.toBeNull();
        await after(31);
        expect(await server.context.gamePlayers.current(bob.id)).toBeNull();
        expect(await mailKinds(bob.id)).toEqual(["settleTimeout"]);
        expect((await openGames(ada.browser))[0]?.attributes.players.map((p) => p.name)).toEqual(["Ada"]);
        await join((await player("Cid")).browser, gameId);
        await create(bob.browser);
    });

    it("never takes out a player with an island", async () => {
        const ada = await player("Ada");
        const gameId = await create(ada.browser);
        flatten(gameId);
        await settle(ada.browser, gameId, 0);
        await after(7 * 24 * 60);
        expect(await server.context.gamePlayers.current(ada.id)).toMatchObject({ id: gameId });
        expect(await mailKinds(ada.id)).toEqual([]);
    });

    it("cancels the game of a creator who chose none", async () => {
        const ada = await player("Ada");
        const bob = await player("Bob");
        const gameId = await create(ada.browser);
        flatten(gameId);
        await join(bob.browser, gameId);
        await settle(bob.browser, gameId, 0);
        await after(31);
        expect(server.host.status(gameId)).toBe(GameStatus.END);
        expect(await server.context.gamePlayers.current(ada.id)).toBeNull();
        expect(await server.context.gamePlayers.current(bob.id)).toBeNull();
        expect((await mailKinds(ada.id)).sort()).toEqual(["gameCancelled", "gameJoined", "settleTimeout"]);
        expect(await mailKinds(bob.id)).toEqual(["gameCancelled"]);
    });

    it("starts again with the server, and has no end at 0", async () => {
        const ada = await player("Ada");
        await create(ada.browser);
        await after(60, { serverStart: Date.now() + 40 * MINUTE });
        await after(60, { minutes: 0 });
        expect(await server.context.gamePlayers.current(ada.id)).not.toBeNull();
    });
});

describe("a player out of a game that goes on", () => {
    it("joins another game once they gave up, and still gets the result of the first", async () => {
        const ada = await player("Ada");
        const bob = await player("Bob");
        const cid = await player("Cid");
        const gameId = await startedGame([ada, bob, cid]);
        expect((await bob.browser.post("/games", SETTINGS)).status).toBe(409);
        expect((await bob.browser.post(`/game/${gameId.toString()}/giveup`)).status).toBe(200);
        const second = await create(bob.browser);
        expect(await server.context.gamePlayers.current(bob.id)).toMatchObject({ id: second });

        expect((await cid.browser.post(`/game/${gameId.toString()}/giveup`)).status).toBe(200);
        const results = await server.context.gamePlayers.players(gameId);
        expect(results.map((p) => [p.displayName, p.result])).toEqual(
            expect.arrayContaining([
                ["Ada", "won"],
                ["Bob", "gaveUp"],
                ["Cid", "gaveUp"],
            ]),
        );
        expect(await mailKinds(bob.id)).toContain("gameEnded");
        // The end of the first game does not take them out of the second
        expect(await server.context.gamePlayers.current(bob.id)).toMatchObject({ id: second });
    });

    it("joins another game once they are defeated", async () => {
        const bob = await player("Bob");
        const gameId = await startedGame([await player("Ada"), bob, await player("Cid")]);
        const game = server.host.getGame(gameId);
        const home = game?.islands.find((i) => i.ownerId === 1);
        if (!game || !home) throw new Error("Bob has no island");
        home.ownerId = null;
        server.host.update();
        await server.lives.written(gameId);
        expect(server.host.status(gameId)).toBe(GameStatus.PLAY);
        expect(await mailKinds(bob.id)).toContain("gameDefeated");
        await create(bob.browser);
    });
});

describe("the game routes with accounts", () => {
    it("take the player from the session, and ignore X-Player-Id", async () => {
        const ada = await player("Ada");
        const bob = await player("Bob");
        const gameId = await create(ada.browser);
        await bob.browser.post(`/games/${gameId.toString()}/join`, { race: Race.RACE0 });
        const view = (await bob.browser.get(`/game/${gameId.toString()}`)).body?.data as {
            attributes: { playerId: number | null };
        };
        expect(view.attributes.playerId).toBe(1);

        const anonymous = await fetch(`${server.base}/game/${gameId.toString()}/chat`, {
            headers: { "x-player-id": "0" },
        });
        expect(anonymous.status).toBe(401);
        const stranger = await player("Cid");
        expect((await stranger.browser.get(`/game/${gameId.toString()}/chat`)).status).toBe(403);
    });

    it("refuse a join that does not come from the game browser", async () => {
        const ada = await player("Ada");
        const gameId = await create(ada.browser);
        const bob = await player("Bob");
        const answer = await bob.browser.post(`/game/${gameId.toString()}/join`, { name: "Bob", race: Race.RACE0 });
        expect(answer.status).toBe(403);
    });
});

describe("a server that does not offer ultra fast, as in production", () => {
    it("says so, and refuses it", async () => {
        await server.close();
        server = await startAccountsServer({}, { poolSize: 5, speeds: ["normal", "fast"] });
        const { browser } = await player("Ada");
        expect((await browser.get("/games")).body?.meta).toEqual({ speeds: ["normal", "fast"], settleMinutes: 0 });
        const answer = await browser.post("/games", { ...SETTINGS, speed: "ultrafast" });
        expect(answer.status).toBe(400);
        expect(server.host.gameIds()).toEqual([]);
    });
});
