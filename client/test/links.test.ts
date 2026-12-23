import { describe, expect, it } from "vitest";
import { edgePoint, firstOwnIslandId, islandLinks } from "../src/links.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { gameInfo, islandInfo, PLAYER } from "./fixtures.ts";

const other = { ...PLAYER, id: 7, name: "Other" };

const game = gameInfo({
    islands: [
        islandInfo({ x: 0, y: 0 }, "0"),
        islandInfo({ x: 0, y: 200, owner: null }, "1"),
        islandInfo({ x: 350, y: 0, owner: other }, "2"),
        islandInfo({ x: 500, y: 0 }, "3"),
    ],
});
const on = { ...DEFAULT_SETTINGS, fastLinks: true };

describe("island links", () => {
    it("links the islands closer than 400, with their direction", () => {
        const links = islandLinks(game, 0, on);
        expect(links.map((l) => l.island.id)).toEqual(["1", "2"]);
        expect(links[0]!.angle).toBeCloseTo(Math.PI / 2);
        expect(links[1]!.distance).toBe(350);
    });

    it("keeps only the player's own islands, or none, as the settings say", () => {
        expect(islandLinks(game, 0, { ...on, fastLinksOwnOnly: true })).toEqual([]);
        expect(islandLinks(game, 0, DEFAULT_SETTINGS)).toEqual([]);
    });

    it("puts a link where its direction leaves the screen", () => {
        expect(edgePoint(0, 100, 50)).toEqual({ x: 100, y: 0 });
        const down = edgePoint(Math.PI / 2, 100, 50);
        expect(down.x).toBeCloseTo(0);
        expect(down.y).toBeCloseTo(50);
        const corner = edgePoint(Math.atan2(1, 1), 100, 50);
        expect(corner.x).toBeCloseTo(50);
        expect(corner.y).toBeCloseTo(50);
    });

    it("finds the player's first island", () => {
        expect(firstOwnIslandId(game)).toBe(0);
        expect(firstOwnIslandId(gameInfo({ islands: [islandInfo({ owner: other })] }))).toBeUndefined();
    });
});
