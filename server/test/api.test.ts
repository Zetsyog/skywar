import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BuildingType, GameStatus, ShipType } from "@skywar/common";
import { createApp, type AppOptions } from "../src/app.ts";
import { getIsland, setStatus } from "../src/game.ts";
import { GameManager } from "../src/gameManager.ts";
import { createTestConfig, placeFinished } from "./helpers.ts";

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
    const manager = new GameManager(createTestConfig(), 1);
    setStatus(manager.startGame("api-test", { devSeed: true }), GameStatus.PLAY);
    const server: Server = createApp(manager, options).listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return { manager, server, base };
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
        const island = getIsland(started.manager.getGame(0)!, 0)!;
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

            const swap = await post("/game/0/yard/swap", { islandId: 0, index: 2, dest: 0 }, at);
            expect(swap.status).toBe(200);
            expect(island.yard.filter((p) => p.started)).toHaveLength(2);

            const cancel = await post("/game/0/yard/cancel", { islandId: 0, index: 2, group: true }, at);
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
            ["/game/0/yard/swap", { islandId: 0, index: -1, dest: 0 }],
            ["/game/0/destroy", { islandId: 0, x: 40, y: 0 }],
            ["/game/0/build", { kind: "ship", islandId: 0, type: "apicopter", count: 0 }],
        ] as const) {
            const res = await post(path, body);
            expect(res.status).toBe(400);
            expect(res.json.errors[0]?.title).toBe("Invalid request body");
        }
    });

    it("reports a refused cancel as 400", async () => {
        const res = await post("/game/0/yard/cancel", { islandId: 0, index: 50 });
        expect(res.status).toBe(400);
        expect(res.json.errors[0]?.detail).toMatch(/no construction/);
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
