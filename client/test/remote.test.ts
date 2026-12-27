import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { Race, ShipType, ApiError } from "@skywar/common";
import { forgetPlayer, gameIdFromPath, remote, storedPlayerId } from "../src/remote.ts";
import { gameInfo, islandInfo } from "./fixtures.ts";

let fetchMock: Mock<typeof fetch>;

function reply(status: number, body: unknown) {
    fetchMock.mockResolvedValueOnce(
        new Response(typeof body === "string" ? body : JSON.stringify(body), {
            status,
            statusText: status === 200 ? "OK" : "Bad Gateway",
        }),
    );
}

function lastRequest(): { url: string; init: RequestInit } {
    const [url, init] = fetchMock.mock.lastCall!;
    return { url: url as string, init: init! };
}

beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("remote", () => {
    function expectPost(path: string, body: unknown) {
        const { url, init } = lastRequest();
        expect(url).toBe(`/api/game/0${path}`);
        expect(init.method).toBe("POST");
        expect(JSON.parse(init.body as string)).toEqual(body);
    }

    it("posts yard cancels, yard swaps and demolitions as JSON", async () => {
        const cancel = { islandId: 0, id: 2, group: true };
        reply(200, { data: [] });
        await remote.cancelProduction(cancel);
        expectPost("/yard/cancel", cancel);

        const swap = { islandId: 0, id: 2, destId: 0 };
        reply(200, { data: [] });
        await remote.swapProduction(swap);
        expectPost("/yard/swap", swap);

        const demolish = { islandId: 0, x: 4, y: 5 };
        reply(200, { data: [] });
        await remote.demolish(demolish);
        expectPost("/destroy", demolish);
        expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it("sends fleet orders with the right method", async () => {
        const options = { oneShot: true, autoColonize: true, priorities: [] };
        const travel = { islandId: 0, units: [1, 2], destId: 3, options };
        reply(200, { data: [] });
        await remote.startTravel(travel);
        expectPost("/travel", travel);

        reply(200, { data: [] });
        await remote.modifyTravel(7, options);
        expect(lastRequest().url).toBe("/api/game/0/travel/7");
        expect(lastRequest().init.method).toBe("PATCH");
        expect(JSON.parse(lastRequest().init.body as string)).toEqual(options);

        reply(200, { data: [] });
        await remote.cancelTravel(7);
        expect(lastRequest().url).toBe("/api/game/0/travel/7");
        expect(lastRequest().init.method).toBe("DELETE");

        reply(200, { data: [] });
        await remote.dropColonists({ islandId: 3, units: [2] });
        expectPost("/drop", { islandId: 3, units: [2] });

        reply(200, { data: [] });
        await remote.destroyUnits({ units: [1] });
        expectPost("/units/destroy", { units: [1] });
    });

    it("reads the game from the default API base", async () => {
        const game = gameInfo();
        reply(200, { data: game });
        await expect(remote.getGameInfo()).resolves.toEqual(game);
        expect(lastRequest().url).toBe("/api/game/0");
    });

    it("reads an island by id", async () => {
        const island = islandInfo({}, "3");
        reply(200, { data: island });
        await expect(remote.getIslandInfo(3)).resolves.toEqual(island);
        expect(lastRequest().url).toBe("/api/game/0/island/3");
    });

    it("passes the abort signal to fetch", async () => {
        reply(200, { data: gameInfo() });
        const controller = new AbortController();
        await remote.getGameInfo(controller.signal);
        expect(lastRequest().init.signal).toBe(controller.signal);
    });

    it("posts build orders as JSON", async () => {
        reply(200, { data: [] });
        const order = { kind: "ship", islandId: 0, type: ShipType.APICOPTER } as const;
        await remote.sendBuild(order);
        const { url, init } = lastRequest();
        expect(url).toBe("/api/game/0/build");
        expect(init.method).toBe("POST");
        expect(new Headers(init.headers).get("content-type")).toBe("application/json");
        expect(JSON.parse(init.body as string)).toEqual(order);
    });

    it("turns a JSON:API error document into an ApiError", async () => {
        reply(400, { errors: [{ status: "400", title: "Order refused", detail: "Not enough resources" }] });
        const error = await remote
            .sendBuild({ kind: "ship", islandId: 0, type: ShipType.APICOPTER })
            .catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ApiError);
        expect(error).toMatchObject({ status: 400, title: "Order refused", message: "Not enough resources" });
    });

    it("reports a failure without an error document by its status", async () => {
        reply(502, "<html>proxy error</html>");
        await expect(remote.getGameInfo()).rejects.toMatchObject({
            status: 502,
            title: "Bad Gateway",
            message: "Request failed with status 502",
        });
    });
});

describe("remote: the player", () => {
    afterEach(() => {
        forgetPlayer();
    });

    it("keeps the id given when joining and sends it with every request", async () => {
        reply(200, { data: { type: "players", id: "3", attributes: { playerId: 3 } } });
        await expect(remote.join({ name: "Ada", race: Race.RACE0 })).resolves.toBe(3);
        expect(storedPlayerId()).toBe(3);
        reply(200, { data: [] });
        await remote.settle({ islandId: 1, x: 12, y: 12 });
        expect(new Headers(lastRequest().init.headers).get("X-Player-Id")).toBe("3");
        reply(200, { data: [] });
        await remote.giveUp();
        expect(lastRequest().url).toBe("/api/game/0/giveup");
        forgetPlayer();
        expect(storedPlayerId()).toBeNull();
    });
});

describe("gameIdFromPath", () => {
    it("reads the game of /play/<gid>, and none from /play/ alone (the dev game)", () => {
        expect(gameIdFromPath("/play/12")).toBe(12);
        expect(gameIdFromPath("/play/12/")).toBe(12);
        expect(gameIdFromPath("/play/")).toBeNull();
        expect(gameIdFromPath("/play/abc")).toBeNull();
        expect(gameIdFromPath("/")).toBeNull();
    });
});
