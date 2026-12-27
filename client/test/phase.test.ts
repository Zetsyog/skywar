import { describe, expect, it } from "vitest";
import { GameStatus, Tile } from "@skywar/common";
import { gamePhase, isFreeIsland, townhallAnchor } from "../src/phase.ts";
import { gameInfo, islandInfo, PLAYER, smallGrid } from "./fixtures.ts";

describe("gamePhase", () => {
    const waiting = (attributes: Parameters<typeof gameInfo>[0] = {}) =>
        gameInfo({ status: GameStatus.WAIT, ...attributes });

    it("tells apart picking a start island and waiting for the others, both WAIT on the server", () => {
        expect(gamePhase(waiting({ islands: [islandInfo({ owner: null })] }))).toBe("install");
        expect(gamePhase(waiting({ islands: [islandInfo({ owner: PLAYER })] }))).toBe("wait");
    });

    it("is join for someone not in the game yet", () => {
        expect(gamePhase(waiting({ playerId: null }))).toBe("join");
    });

    it("follows the server once the game has started", () => {
        expect(gamePhase(gameInfo({ status: GameStatus.PLAY }))).toBe("play");
        expect(gamePhase(gameInfo({ status: GameStatus.END }))).toBe("end");
    });
});

describe("isFreeIsland", () => {
    it("is an island with no owner and no fleet", () => {
        expect(isFreeIsland(islandInfo({ owner: null }))).toBe(true);
        expect(isFreeIsland(islandInfo({ owner: PLAYER }))).toBe(false);
        expect(isFreeIsland(islandInfo({ owner: null, fleets: [{ ownerId: 1, units: [] }] }))).toBe(false);
    });
});

describe("townhallAnchor", () => {
    // The fixture's land is the 3×3 square from (11, 11) to (13, 13); a 2×2 on (x, y) covers x..x+1, y-1..y
    it("anchors on the hovered tile when the townhall fits there", () => {
        expect(townhallAnchor(smallGrid(), 11, 12)).toEqual({ x: 11, y: 12 });
    });

    it("moves the anchor so that the townhall still covers the hovered tile", () => {
        expect(townhallAnchor(smallGrid(), 13, 12)).toEqual({ x: 12, y: 12 });
        expect(townhallAnchor(smallGrid(), 11, 11)).toEqual({ x: 11, y: 12 });
        expect(townhallAnchor(smallGrid(), 13, 11)).toEqual({ x: 12, y: 12 });
    });

    it("finds nothing where no townhall fits on land", () => {
        const grid = smallGrid();
        grid[12]![12] = Tile.ETHER;
        expect(townhallAnchor(grid, 12, 12)).toBeNull();
        expect(townhallAnchor(smallGrid(), 5, 5)).toBeNull();
    });
});
