import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GameStatus, type GameStreamMessage, ShipType } from "@skywar/common";
import { setStatus } from "@skywar/engine";
import { createApp } from "../src/app.ts";
import { GameEvents } from "../src/game/events.ts";
import { InProcessGameHost } from "../src/game/gameHost.ts";
import { createTestConfig, startGame } from "./helpers.ts";

let host: InProcessGameHost;
let events: GameEvents;
let server: Server;
let base: string;

beforeEach(async () => {
    host = new InProcessGameHost(createTestConfig(), { poolSize: 1 });
    setStatus(startGame(host, "events-test", { devSeed: true }), GameStatus.PLAY);
    events = new GameEvents();
    server = createApp(host, { events }).listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port.toString()}`;
});

afterEach(() => {
    host.stop();
    events.close();
    server.close();
});

/** Open the game's event stream and read its messages as they come */
async function openStream(controller: AbortController, query = "") {
    const res = await fetch(`${base}/game/0/events${query}`, { signal: controller.signal });
    if (!res.body) throw new Error("the event stream has no body");
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    /** @returns the data of the next message */
    async function next(): Promise<GameStreamMessage> {
        for (;;) {
            const end = buffer.indexOf("\n\n");
            if (end >= 0) {
                const message = buffer.slice(0, end);
                buffer = buffer.slice(end + 2);
                const data = message.split("\n").find((line) => line.startsWith("data: "));
                if (data) return JSON.parse(data.slice("data: ".length)) as GameStreamMessage;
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
        // compressed, and flushed after each message, or the messages below would not come
        expect(res.headers.get("content-encoding")).toBe("gzip");
        expect(await next()).toMatchObject({ tick: 0, status: GameStatus.PLAY });
        host.update();
        const message = await next();
        expect(message).toMatchObject({ tick: 1, status: GameStatus.PLAY });
        expect(message.game.attributes.currentTime).toBe(1);
        controller.abort();
    });

    it("carries the view of the player the stream names, as GET /game/:gid gives it", async () => {
        const controller = new AbortController();
        const { next } = await openStream(controller, "?player=1");
        const { game } = await next();
        expect(game).toEqual(host.view(0, 1, { kind: "game" }));
        expect(game.attributes.playerId).toBe(1);
        controller.abort();
        // a dev game without a player: player 0
        const other = new AbortController();
        expect((await (await openStream(other)).next()).game.attributes.playerId).toBe(0);
        other.abort();
    });

    it("refuses a stream for an unknown player", async () => {
        const res = await fetch(`${base}/game/0/events?player=99`);
        expect(res.status).toBe(401);
        await res.text();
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
        expect(await next()).toMatchObject({ tick: 0, status: GameStatus.PLAY });
        host.update();
        expect(await next()).toMatchObject({ tick: 1, status: GameStatus.PLAY });
        controller.abort();
    });

    it("forgets a client that went away", async () => {
        const controller = new AbortController();
        const { next } = await openStream(controller);
        await next();
        expect(events.count(0)).toBe(1);
        controller.abort();
        await expect.poll(() => events.count(0)).toBe(0);
    });
});
