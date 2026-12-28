import express from "express";
import { describe, expect, it } from "vitest";
import { HttpError } from "../src/network.ts";
import { isLocalNetworkOrigin, originCheck } from "../src/platform/auth/origin.ts";

/** @returns the status the check answers a request with */
async function statusOf(method: string, headers: Record<string, string>): Promise<number> {
    const app = express();
    app.use(originCheck(["http://site.test", "http://game.test"]));
    app.all("/x", (_req, res) => {
        res.status(204).end();
    });
    app.use(((err, _req, res, _next) => {
        res.status(err instanceof HttpError ? err.status : 500).end();
    }) satisfies express.ErrorRequestHandler);
    const server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address() as { port: number };
    try {
        return (await fetch(`http://127.0.0.1:${port.toString()}/x`, { method, headers })).status;
    } finally {
        server.close();
    }
}

describe("isLocalNetworkOrigin", () => {
    it("takes private addresses and local names", () => {
        for (const o of [
            "http://192.168.1.50:5173",
            "http://10.0.0.2",
            "http://172.20.1.1:3000",
            "http://box.local:5173",
            "http://nas:5173",
            "http://localhost:5173",
        ]) {
            expect(isLocalNetworkOrigin(o), o).toBe(true);
        }
    });

    it("refuses the internet", () => {
        for (const o of [
            "https://evil.test",
            "http://8.8.8.8",
            "http://172.32.0.1",
            "http://192.168.1.1.evil.test",
            "null",
            "http://box.local/path",
        ]) {
            expect(isLocalNetworkOrigin(o), o).toBe(false);
        }
    });
});

describe("originCheck", () => {
    it("lets the site's own pages change things", async () => {
        expect(await statusOf("POST", { origin: "http://site.test" })).toBe(204);
        expect(await statusOf("DELETE", { origin: "http://game.test" })).toBe(204);
    });

    it("refuses another site's pages", async () => {
        expect(await statusOf("POST", { origin: "http://evil.test" })).toBe(403);
        expect(await statusOf("PATCH", { origin: "null" })).toBe(403);
        expect(await statusOf("POST", { "sec-fetch-site": "cross-site" })).toBe(403);
    });

    it("lets reads through, and clients that are no browser page", async () => {
        expect(await statusOf("GET", { origin: "http://evil.test" })).toBe(204);
        expect(await statusOf("POST", {})).toBe(204);
        expect(await statusOf("POST", { "sec-fetch-site": "same-origin" })).toBe(204);
    });
});
