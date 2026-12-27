import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { InProcessGameHost } from "../src/game/gameHost.ts";
import { createTestConfig, startGame } from "./helpers.ts";

let dir: string;
let server: Server;
let base: string;

/** Write a file of the static folder */
function put(file: string, text: string) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
}

beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), "skywar-static-"));
    put("web/index.html", "the website");
    put("web/assets/index-AbCd1234.js", "web code");
    put("web/assets/intro.jpg", "picture");
    put("client/index.html", "the game");
    put("client/assets/index-Zz_9-xYw.js", "game code");
    const host = new InProcessGameHost(createTestConfig(), { poolSize: 1 });
    startGame(host, "static-test", { devSeed: true });
    server = createApp(host, { staticDir: dir }).listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
    server.close();
    rmSync(dir, { recursive: true });
});

describe("with a static folder", () => {
    it("serves the API under /api", async () => {
        const health = await fetch(`${base}/api/health`);
        expect(await health.json()).toEqual({ status: "ok" });
        expect((await fetch(`${base}/api/game/0`)).status).toBe(200);
        const missing = await fetch(`${base}/api/nothing`);
        expect(missing.status).toBe(404);
        expect(missing.headers.get("content-type")).toContain("json");
    });

    it("answers the website's pages with its index", async () => {
        for (const page of ["/", "/players", "/results/12", "/health", "/playground"]) {
            const res = await fetch(`${base}${page}`);
            expect(res.status, page).toBe(200);
            expect(await res.text(), page).toBe("the website");
            expect(res.headers.get("cache-control"), page).toBe("no-cache");
        }
    });

    it("answers the game's pages with the client's index", async () => {
        for (const page of ["/play", "/play/", "/play/12"]) {
            expect(await (await fetch(`${base}${page}`)).text(), page).toBe("the game");
        }
    });

    it("serves the files, the hashed ones to be kept", async () => {
        const web = await fetch(`${base}/assets/index-AbCd1234.js`);
        expect(await web.text()).toBe("web code");
        expect(web.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
        const game = await fetch(`${base}/play/assets/index-Zz_9-xYw.js`);
        expect(await game.text()).toBe("game code");
        const picture = await fetch(`${base}/assets/intro.jpg`);
        expect(picture.headers.get("cache-control")).toBe("no-cache");
    });

    it("refuses a missing file rather than giving it the index", async () => {
        expect((await fetch(`${base}/assets/gone.png`)).status).toBe(404);
        expect((await fetch(`${base}/play/assets/gone.js`)).status).toBe(404);
    });
});
