import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GameStatus, ShipType } from "@skywar/common";
import { setStatus } from "@skywar/engine";
import { createApp } from "../src/app.ts";
import { GameManager } from "../src/gameManager.ts";
import { createTestConfig } from "./helpers.ts";

let manager: GameManager;
let server: Server;
let base: string;

beforeEach(async () => {
    manager = new GameManager(createTestConfig(), 1);
    setStatus(manager.startGame("events-test", { devSeed: true }), GameStatus.PLAY);
    server = createApp(manager).listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port.toString()}`;
});

afterEach(() => {
    manager.stop();
    server.close();
});

/** Open the game's event stream and read its messages as they come */
async function openStream(controller: AbortController) {
    const res = await fetch(`${base}/game/0/events`, { signal: controller.signal });
    if (!res.body) throw new Error("the event stream has no body");
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    /** @returns the data of the next message */
    async function next(): Promise<unknown> {
        for (;;) {
            const end = buffer.indexOf("\n\n");
            if (end >= 0) {
                const message = buffer.slice(0, end);
                buffer = buffer.slice(end + 2);
                const data = message.split("\n").find((line) => line.startsWith("data: "));
                if (data) return JSON.parse(data.slice("data: ".length));
                continue;
            }
            const { value, done } = await reader.read();
            if (done) throw new Error("the event stream ended");
            buffer += value;
        }
    }
    return { res, next };
}

describe("game events", () => {
    it("streams the game's state, then every tick", async () => {
        const controller = new AbortController();
        const { res, next } = await openStream(controller);
        expect(res.headers.get("content-type")).toContain("text/event-stream");
        expect(await next()).toEqual({ tick: 0, status: GameStatus.PLAY });
        manager.update();
        expect(await next()).toEqual({ tick: 1, status: GameStatus.PLAY });
        controller.abort();
    });

    it("tells the clients about an accepted order, not a refused one", async () => {
        const controller = new AbortController();
        const { next } = await openStream(controller);
        await next();
        const send = (method: string, path: string, body: unknown) =>
            fetch(base + path, {
                method,
                headers: { "content-type": "application/json" },
                body: JSON.stringify(body),
            });
        const refused = { kind: "ship", islandId: 0, type: ShipType.APICOPTER, count: 0 };
        expect((await send("POST", "/game/0/build", refused)).status).toBe(400);
        expect((await send("PUT", "/game/0/research", { list: [] })).status).toBe(200);
        // The refused order sent nothing: the next message is the accepted one
        expect(await next()).toEqual({ tick: 0, status: GameStatus.PLAY });
        manager.update();
        expect(await next()).toEqual({ tick: 1, status: GameStatus.PLAY });
        controller.abort();
    });

    it("forgets a client that went away", async () => {
        const controller = new AbortController();
        const { next } = await openStream(controller);
        await next();
        expect(manager.events.count(0)).toBe(1);
        controller.abort();
        await expect.poll(() => manager.events.count(0)).toBe(0);
    });
});
