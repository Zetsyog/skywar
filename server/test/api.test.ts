import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BuildingType, GameStatus, Race, ShipType, Technology, Tile } from "@skywar/common";
import { getIsland, setStatus } from "@skywar/engine";
import { createApp, type AppOptions } from "../src/app.ts";
import { InProcessGameHost } from "../src/game/gameHost.ts";
import { createTestConfig, placeFinished, startGame } from "./helpers.ts";

interface Doc {
    data: {
        type: string;
        attributes: {
            islands: unknown[];
            yard: { type: string }[];
            placedBuildings: { type: string }[];
            fleets: unknown[];
        };
    };
    errors: { status: string; title: string; detail: string }[];
}

/** Start a dev-seeded game behind a real HTTP server on a random port */
async function startServer(options: AppOptions = {}) {
    const host = new InProcessGameHost(createTestConfig(), { poolSize: 1 });
    setStatus(startGame(host, "api-test", { devSeed: true }), GameStatus.PLAY);
    const server: Server = createApp(host, options).listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { host, server, base };
}

let server: Server;
let base: string;

beforeAll(async () => {
    ({ server, base } = await startServer());
});

afterAll(() => {
    server.close();
});

async function get(path: string, headers: Record<string, string> = {}) {
    const res = await fetch(base + path, { headers });
    return { status: res.status, json: (await res.json()) as Doc };
}

async function post(path: string, body: unknown, at = base) {
    const res = await fetch(at + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: typeof body === "string" ? body : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as Doc };
}

/**
 * The request a browser makes to revalidate what it has. Set by hand, If-None-Match makes fetch add
 * `Cache-Control: no-cache`, which asks for a full answer: override it.
 */
function revalidate(etag: string) {
    return { headers: { "if-none-match": etag, "cache-control": "max-age=0" } };
}

describe("HTTP API: views", () => {
    it("answers 304 to a client that has the view, until the game changes", async () => {
        const { host, server: own, base: at } = await startServer();
        try {
            const first = await fetch(at + "/game/0");
            const etag = first.headers.get("etag")!;
            expect(etag).toMatch(/^"[\w-]+\.0"$/);
            expect(first.headers.get("cache-control")).toBe("private, no-cache");
            expect(first.headers.get("vary")).toMatch(/X-Player-Id/i);
            await first.json();

            const again = await fetch(at + "/game/0", revalidate(etag));
            expect(again.status).toBe(304);

            const other = await fetch(at + "/game/0", { headers: { ...revalidate(etag).headers, "x-player-id": "1" } });
            expect(other.status).toBe(200);
            expect(other.headers.get("etag")).not.toBe(etag);
            await other.json();

            host.update();
            const changed = await fetch(at + "/game/0", revalidate(etag));
            expect(changed.status).toBe(200);
            expect(changed.headers.get("etag")).not.toBe(etag);
            await changed.json();
        } finally {
            own.close();
        }
    });

    it("tags island views too, and sends no tag with a 404", async () => {
        const island = await fetch(base + "/game/0/island/0");
        const etag = island.headers.get("etag")!;
        await island.json();
        expect((await fetch(base + "/game/0/island/0", revalidate(etag))).status).toBe(304);
        const missing = await fetch(base + "/game/0/island/999");
        expect(missing.status).toBe(404);
        expect(missing.headers.get("etag")).toBeNull();
        await missing.json();
    });

    it("gzips the answers", async () => {
        const res = await fetch(base + "/game/0", { headers: { "accept-encoding": "gzip" } });
        expect(res.headers.get("content-encoding")).toBe("gzip");
        expect((await res.json()) as Doc).toHaveProperty("data.type", "games");
    });
});

describe("HTTP API: chat", () => {
    async function write(body: unknown, playerId = "0") {
        const res = await fetch(base + "/game/0/chat", {
            method: "POST",
            headers: { "content-type": "application/json", "x-player-id": playerId },
            body: JSON.stringify(body),
        });
        return res.status;
    }

    async function read(playerId: string, since?: number) {
        const query = since === undefined ? "" : `?since=${since.toString()}`;
        const res = await fetch(base + "/game/0/chat" + query, { headers: { "x-player-id": playerId } });
        return {
            status: res.status,
            messages: ((await res.json()) as { data: { text: string; from: number }[] }).data,
        };
    }

    it("sends a message to the players of its channel, and lists what each player can read", async () => {
        expect(await write({ text: "hello all", channel: 0b11 })).toBe(200);
        expect(await write({ text: "only me", channel: 0 })).toBe(200);
        const mine = await read("0");
        expect(mine.messages.map((m) => m.text)).toEqual(["hello all", "only me"]);
        expect((await read("1")).messages.map((m) => m.text)).toEqual(["hello all"]);
        expect((await read("0", 0)).messages.map((m) => m.text)).toEqual(["only me"]);
    });

    it("refuses an empty or too long message, a bad channel and a bad since", async () => {
        expect(await write({ text: "  ", channel: 1 })).toBe(400);
        expect(await write({ text: "x".repeat(151), channel: 1 })).toBe(400);
        expect(await write({ text: "hi", channel: -1 })).toBe(400);
        expect((await read("0", -2)).status).toBe(400);
    });

    it("refuses an unknown player", async () => {
        expect(await write({ text: "hi", channel: 1 }, "99")).toBe(401);
    });
});

describe("HTTP API: reading", () => {
    it("answers the health check", async () => {
        const res = await fetch(base + "/health");
        expect(await res.json()).toEqual({ status: "ok" });
    });

    it("returns game info as a JSON:API document", async () => {
        const { status, json } = await get("/game/0");
        expect(status).toBe(200);
        expect(json.data.type).toBe("games");
        expect(json.data.attributes.islands.length).toBeGreaterThan(0);
    });

    it("hides other players' islands details", async () => {
        const { json } = await get("/game/0/island/1", { "x-player-id": "0" });
        expect(json.data.attributes.yard).toEqual([]);
        expect(json.data.attributes.fleets).toEqual([]);
    });

    it("shows the player their own island's fleet", async () => {
        const { json } = await get("/game/0/island/0", { "x-player-id": "0" });
        expect(json.data.attributes.fleets).toHaveLength(1);
    });

    it("returns 404 for unknown games and islands", async () => {
        expect((await get("/game/42")).status).toBe(404);
        const island = await get("/game/0/island/999");
        expect(island.status).toBe(404);
        expect(island.json.errors[0]?.title).toBe("Island not found");
    });

    it("returns 400 for ids that are not non-negative integers", async () => {
        expect((await get("/game/abc")).status).toBe(400);
        expect((await get("/game/0/island/-1")).status).toBe(400);
        expect((await get("/game/0/island/1.5")).status).toBe(400);
    });

    it("returns 401 for an unknown player", async () => {
        const { status, json } = await get("/game/0", { "x-player-id": "99" });
        expect(status).toBe(401);
        expect(json.errors[0]?.title).toBe("Not logged in");
    });

    it("answers unknown routes with a JSON:API 404", async () => {
        const { status, json } = await get("/nope");
        expect(status).toBe(404);
        expect(json.errors[0]).toMatchObject({ status: "404", title: "Not found" });
    });
});

describe("HTTP API: orders", () => {
    it("validates build requests", async () => {
        const bad = await post("/game/0/build", { kind: "building", islandId: 0, type: "townhall", x: 99, y: 0 });
        expect(bad.status).toBe(400);
        expect(bad.json.errors[0]?.title).toBe("Invalid request body");

        const noTile = await post("/game/0/build", { kind: "building", islandId: 0, type: "townhall" });
        expect(noTile.status).toBe(400);
    });

    it("rejects a body that is not JSON", async () => {
        const res = await post("/game/0/build", "{not json");
        expect(res.status).toBe(400);
        expect(res.json.errors[0]?.title).toBe("Invalid JSON");
    });

    it("reports game rule refusals as 400", async () => {
        const res = await post("/game/0/build", { kind: "building", islandId: 1, type: "townhall", x: 12, y: 12 });
        expect(res.status).toBe(400);
        expect(res.json.errors[0]).toMatchObject({ title: "Order refused" });
        expect(res.json.errors[0]?.detail).toMatch(/own the island/);
    });

    it("routes ship orders to the ship rules", async () => {
        // The dev island has no Workshop yet
        const res = await post("/game/0/build", { kind: "ship", islandId: 0, type: "apicopter" });
        expect(res.status).toBe(400);
        expect(res.json.errors[0]?.detail).toBe("Missing required buildings");
    });

    it("queues an accepted building and shows it on the island", async () => {
        // The 3×3 centre of every island is land, so a Field (2×2) fits at (12, 12)
        const res = await post("/game/0/build", { kind: "building", islandId: 0, type: "field", x: 12, y: 12 });
        expect(res.status).toBe(200);

        const { json } = await get("/game/0/island/0");
        const types = [...json.data.attributes.yard, ...json.data.attributes.placedBuildings].map((c) => c.type);
        expect(types).toContain(BuildingType.FIELD);
    });
});

describe("HTTP API: yard and demolish", () => {
    /** A fresh game whose island 0 has a townhall, a workshop and a farm, and people */
    async function yardServer() {
        const started = await startServer();
        const island = getIsland(started.host.getGame(0)!, 0)!;
        placeFinished(island, BuildingType.TOWNHALL, 30, 30);
        placeFinished(island, BuildingType.WORKSHOP, 26, 26);
        placeFinished(island, BuildingType.FIELD, 24, 24);
        island.population = 10;
        return { ...started, island };
    }

    it("queues several ships, cancels a stack and reorders the yard", async () => {
        const { server: yard, base: at, island } = await yardServer();
        try {
            const order = { kind: "ship", islandId: 0, type: "apicopter", count: 3 };
            expect((await post("/game/0/build", order, at)).status).toBe(200);
            expect(island.yard).toHaveLength(3);

            const [first, , third] = island.yard.map((p) => p.id);
            const swap = await post("/game/0/yard/swap", { islandId: 0, id: third, destId: first }, at);
            expect(swap.status).toBe(200);
            expect(island.yard.filter((p) => p.started)).toHaveLength(2);

            const cancel = await post("/game/0/yard/cancel", { islandId: 0, id: island.yard[2]?.id, group: true }, at);
            expect(cancel.status).toBe(200);
            expect(island.yard.map((p) => p.type)).toEqual([ShipType.APICOPTER, ShipType.APICOPTER]);
        } finally {
            yard.close();
        }
    });

    it("demolishes a building", async () => {
        const { server: yard, base: at, island } = await yardServer();
        try {
            expect((await post("/game/0/destroy", { islandId: 0, x: 24, y: 24 }, at)).status).toBe(200);
            expect(island.placedBuildings.some((b) => b.type === BuildingType.FIELD)).toBe(false);

            const townhall = await post("/game/0/destroy", { islandId: 0, x: 30, y: 30 }, at);
            expect(townhall.status).toBe(400);
            expect(townhall.json.errors[0]?.detail).toMatch(/townhall/);
        } finally {
            yard.close();
        }
    });

    it("validates the bodies", async () => {
        for (const [path, body] of [
            ["/game/0/yard/cancel", { islandId: 0 }],
            ["/game/0/yard/swap", { islandId: 0, id: -1, destId: 0 }],
            ["/game/0/destroy", { islandId: 0, x: 40, y: 0 }],
            ["/game/0/build", { kind: "ship", islandId: 0, type: "apicopter", count: 0 }],
        ] as const) {
            const res = await post(path, body);
            expect(res.status).toBe(400);
            expect(res.json.errors[0]?.title).toBe("Invalid request body");
        }
    });

    it("reports a refused cancel as 400", async () => {
        const res = await post("/game/0/yard/cancel", { islandId: 0, id: 50 });
        expect(res.status).toBe(400);
        expect(res.json.errors[0]?.detail).toMatch(/no longer in the yard/);
    });
});

describe("HTTP API: CORS", () => {
    it("sends no CORS headers by default", async () => {
        const res = await fetch(base + "/health", { headers: { origin: "http://elsewhere.test" } });
        expect(res.headers.get("access-control-allow-origin")).toBeNull();
    });

    it("allows the configured client origin", async () => {
        const cors = await startServer({ clientOrigin: "http://client.test" });
        try {
            const res = await fetch(cors.base + "/health", { headers: { origin: "http://client.test" } });
            expect(res.headers.get("access-control-allow-origin")).toBe("http://client.test");
        } finally {
            cors.server.close();
        }
    });
});

describe("HTTP API: fleets", () => {
    const options = { oneShot: true, autoColonize: false, priorities: [] };

    /** A fresh dev game whose island 1 is free and 100 away from the home island */
    async function fleetServer() {
        const started = await startServer();
        const game = started.host.getGame(0)!;
        const [home, free] = game.islands;
        free!.x = home!.x + 100;
        free!.y = home!.y;
        const units = home!.fleets[0]!.units;
        const apicopters = units.filter((u) => u.type === ShipType.APICOPTER).map((u) => u.id);
        const balloon = units.find((u) => u.type === ShipType.BALLOON)!.id;
        return { ...started, game, home: home!, free: free!, apicopters, balloon };
    }

    async function send(at: string, method: string, path: string, body?: unknown) {
        const res = await fetch(at + path, {
            method,
            headers: { "content-type": "application/json" },
            body: body === undefined ? null : JSON.stringify(body),
        });
        return { status: res.status, json: (await res.json()) as Doc };
    }

    it("sends a fleet, changes its orders and calls it back", async () => {
        const { server: s, base: at, game, free, apicopters } = await fleetServer();
        try {
            const order = { islandId: 0, units: apicopters.slice(0, 2), destId: free.id, options };
            expect((await post("/game/0/travel", order, at)).status).toBe(200);
            const [travel] = game.travels;
            expect(travel?.destId).toBe(free.id);

            const info = (await (await fetch(at + "/game/0")).json()) as {
                data: { attributes: { travels: { id: number; units: unknown[] }[] } };
            };
            expect(info.data.attributes.travels.map((t) => [t.id, t.units.length])).toEqual([[travel!.id, 2]]);

            const patched = await send(at, "PATCH", `/game/0/travel/${travel!.id.toString()}`, {
                ...options,
                oneShot: false,
            });
            expect(patched.status).toBe(200);
            expect(travel!.options.oneShot).toBe(false);

            expect((await send(at, "DELETE", `/game/0/travel/${travel!.id.toString()}`)).status).toBe(200);
            expect(travel!.isReturning).toBe(true);

            const again = await send(at, "DELETE", `/game/0/travel/${travel!.id.toString()}`);
            expect(again.status).toBe(400);
            expect(again.json.errors[0]?.detail).toBe("This fleet is already on its way back");
        } finally {
            s.close();
        }
    });

    it("lands a colonist and scraps a unit", async () => {
        const { server: s, base: at, home, free, apicopters, balloon } = await fleetServer();
        try {
            free.fleets.push({ ownerId: 0, units: home.fleets[0]!.units.splice(-1, 1) });
            expect((await post("/game/0/drop", { islandId: free.id, units: [balloon] }, at)).status).toBe(200);
            expect(free.ownerId).toBe(0);

            expect((await post("/game/0/units/destroy", { units: [apicopters[0]] }, at)).status).toBe(200);
            expect(home.fleets[0]!.units).toHaveLength(apicopters.length - 1);
        } finally {
            s.close();
        }
    });

    it("reports refused fleet orders as 400", async () => {
        const { server: s, base: at, free } = await fleetServer();
        try {
            const res = await post("/game/0/drop", { islandId: free.id, units: [4242] }, at);
            expect(res.status).toBe(400);
            expect(res.json.errors[0]?.title).toBe("Order refused");
            expect((await send(at, "DELETE", "/game/0/travel/77")).json.errors[0]?.detail).toBe("Travel not found");
            expect((await send(at, "DELETE", "/game/0/travel/x")).status).toBe(400);
        } finally {
            s.close();
        }
    });

    it("validates the bodies", async () => {
        for (const [method, path, body] of [
            ["POST", "/game/0/travel", { islandId: 0, units: [], destId: 1, options }],
            ["POST", "/game/0/travel", { islandId: 0, units: [1], destId: 1 }],
            ["PATCH", "/game/0/travel/0", { oneShot: true }],
            ["POST", "/game/0/drop", { islandId: 0 }],
            ["POST", "/game/0/units/destroy", { units: "all" }],
        ] as const) {
            const res = await send(base, method, path, body);
            expect(res.status).toBe(400);
            expect(res.json.errors[0]?.title).toBe("Invalid request body");
        }
    });
});

describe("HTTP API: fights", () => {
    it("serves the history of a fight to its players only", async () => {
        const started = await startServer();
        const game = started.host.getGame(0)!;
        game.outbox.fights.push({
            id: 3,
            tick: 0,
            islandId: 1,
            attackerId: 0,
            defenderId: 1,
            units: [],
            buildings: [],
            history: [{ kind: "destroy", actors: [{ kind: "population" }] }],
        });
        // the next tick moves the record to the history, where the view reads it
        started.host.update();
        const res = await fetch(started.base + "/game/0/fight/3");
        const doc = (await res.json()) as { data: { type: string; attributes: { history: unknown[] } } };
        expect(res.status).toBe(200);
        expect(doc.data.type).toBe("fights");
        expect(doc.data.attributes.history).toHaveLength(1);

        const outsider = await fetch(started.base + "/game/0/fight/3", { headers: { "x-player-id": "2" } });
        expect(outsider.status).toBe(404);
        expect((await fetch(started.base + "/game/0/fight/9")).status).toBe(404);
        started.server.close();
    });
});

describe("HTTP API: joining a game", () => {
    async function startLobby() {
        const host = new InProcessGameHost({ ...createTestConfig(), PLAYERS_MAX: 2 }, { poolSize: 1 });
        const game = startGame(host, "lobby");
        for (const island of game.islands) island.grid = island.grid.map((col) => col.map(() => Tile.DIRT));
        const lobby: Server = createApp(host).listen(0);
        await new Promise((resolve) => lobby.once("listening", resolve));
        return { game, lobby, at: `http://127.0.0.1:${(lobby.address() as AddressInfo).port}` };
    }

    async function send(at: string, path: string, body: unknown, playerId?: number) {
        const res = await fetch(at + path, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                ...(playerId === undefined ? {} : { "x-player-id": playerId.toString() }),
            },
            body: JSON.stringify(body),
        });
        return { status: res.status, json: (await res.json()) as { data: { attributes: { playerId: number } } } };
    }

    it("shows a lobby to someone who has not joined, then joins, settles and gives up", async () => {
        const { game, lobby, at } = await startLobby();
        const view = (await (await fetch(at + "/game/0")).json()) as {
            data: { attributes: { playerId: number | null; playersMax: number; status: GameStatus } };
        };
        expect(view.data.attributes).toMatchObject({ playerId: null, playersMax: 2, status: GameStatus.WAIT });
        expect((await send(at, "/game/0/build", {})).status).toBe(401);

        const ada = await send(at, "/game/0/join", { name: "Ada", race: Race.RACE0 });
        expect(ada.status).toBe(200);
        expect(ada.json.data.attributes.playerId).toBe(0);
        expect((await send(at, "/game/0/join", { name: "Ada", race: Race.RACE0 })).status).toBe(400);
        expect((await send(at, "/game/0/join", { name: "", race: Race.RACE0 })).status).toBe(400);
        const bob = await send(at, "/game/0/join", { name: "Bob", race: Race.RACE0 });

        expect((await send(at, "/game/0/settle", { islandId: 0, x: 12, y: 12 }, 0)).status).toBe(200);
        expect((await send(at, "/game/0/settle", { islandId: 1, x: 12, y: 12 }, 1)).status).toBe(200);
        expect(game.status).toBe(GameStatus.PLAY);

        expect((await send(at, "/game/0/giveup", {}, bob.json.data.attributes.playerId)).status).toBe(200);
        expect(game.status).toBe(GameStatus.END);
        lobby.close();
    });
});

describe("HTTP API: research", () => {
    async function send(at: string, method: string, path: string, body: unknown) {
        const res = await fetch(at + path, {
            method,
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
        });
        return res.status;
    }

    it("sets, swaps and saves the research orders, and switches ESCORT", async () => {
        const started = await startServer();
        const player = started.host.getGame(0)!.players[0]!;
        const at = started.base + "/game/0";

        expect(await send(at, "PUT", "/research", { list: [Technology.SHIELDS, Technology.VRILLE] })).toBe(200);
        expect(await send(at, "POST", "/research/swap", { a: 0, b: 1 })).toBe(200);
        expect(player.research.map((r) => r.technology)).toEqual([Technology.VRILLE, Technology.SHIELDS]);
        expect(
            await send(at, "PUT", "/research/models", {
                models: [{ name: "Fast", technologies: [Technology.VRILLE] }],
            }),
        ).toBe(200);
        expect(player.researchModels).toEqual([{ name: "Fast", technologies: [Technology.VRILLE] }]);

        player.technologies.push(Technology.ESCORT);
        expect(await send(at, "POST", "/technology", { technology: Technology.ESCORT, enabled: false })).toBe(200);
        expect(player.disabledTechnologies).toEqual([Technology.ESCORT]);

        const doc = (await (await fetch(at)).json()) as {
            data: { attributes: { playerResources: { research: unknown[]; disabledTechnologies: string[] } } };
        };
        expect(doc.data.attributes.playerResources.research).toHaveLength(2);
        expect(doc.data.attributes.playerResources.disabledTechnologies).toEqual([Technology.ESCORT]);
        started.server.close();
    });

    it("refuses bad orders with 400", async () => {
        const at = base + "/game/0";
        expect(await send(at, "PUT", "/research", { list: ["NOPE"] })).toBe(400);
        expect(await send(at, "PUT", "/research", { list: [Technology.DANGREN_HERITAGE] })).toBe(400);
        expect(await send(at, "POST", "/research/swap", { a: 100, b: 101 })).toBe(400);
        expect(await send(at, "POST", "/technology", { technology: Technology.SHIELDS, enabled: true })).toBe(400);
        expect(await send(at, "PUT", "/research/models", { models: [{ name: "", technologies: [] }] })).toBe(400);
    });
});
