import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GameStatus } from "@skywar/common";
import { createApp } from "../src/app.ts";
import { setStatus } from "../src/game.ts";
import { GameManager } from "../src/gameManager.ts";
import { createTestConfig } from "./helpers.ts";

interface Doc {
    data: { type: string; attributes: { islands: unknown[]; yard: unknown[]; fleet: unknown } };
    errors: { title: string; detail: string }[];
}

let server: Server;
let base: string;

beforeAll(async () => {
    const manager = new GameManager(createTestConfig(), 1);
    setStatus(manager.startGame("api-test", { devSeed: true }), GameStatus.PLAY);
    server = createApp(manager).listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
    server.close();
});

async function post(path: string, body: unknown) {
    const res = await fetch(base + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as Doc };
}

describe("HTTP API", () => {
    it("returns game info as a JSON:API document", async () => {
        const res = await fetch(base + "/game/0");
        expect(res.status).toBe(200);
        const json = (await res.json()) as Doc;
        expect(json.data.type).toBe("games");
        expect(json.data.attributes.islands.length).toBeGreaterThan(0);
    });

    it("hides other players' islands details", async () => {
        const res = await fetch(base + "/game/0/island/1", { headers: { "x-player-id": "0" } });
        const json = (await res.json()) as Doc;
        expect(json.data.attributes.yard).toEqual([]);
        expect(json.data.attributes.fleet).toBeNull();
    });

    it("validates build requests", async () => {
        const bad = await post("/game/0/build", { kind: "building", islandId: 0, type: "townhall", x: 99, y: 0 });
        expect(bad.status).toBe(400);
        expect(bad.json.errors[0]?.title).toBe("Invalid request body");

        const noTile = await post("/game/0/build", { kind: "building", islandId: 0, type: "townhall" });
        expect(noTile.status).toBe(400);
    });

    it("reports game rule refusals as 400", async () => {
        const res = await post("/game/0/build", { kind: "building", islandId: 1, type: "townhall", x: 12, y: 12 });
        expect(res.status).toBe(400);
        expect(res.json.errors[0]?.detail).toMatch(/own the island/);
    });

    it("returns 404 for unknown games", async () => {
        const res = await fetch(base + "/game/42");
        expect(res.status).toBe(404);
    });
});
