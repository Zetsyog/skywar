import { describe, expect, it } from "vitest";
import { islandDrawOrder, type DrawItem } from "../src/isleDepth.ts";
import type { TerrainSprite } from "../src/isleTerrain.ts";

function ground(x: number, y: number): TerrainSprite {
    return { tile: { x, y }, kind: "ground", path: `t${String(x)}-${String(y)}`, x: 0, y: 0, cropTop: 0, fog: 0 };
}

interface B {
    key: string;
    x: number;
    y: number;
    big: boolean;
}

/** @returns the order as names: a tile's ground "x,y", a building's key, a selection "s x,y" */
function names(items: DrawItem<B>[]): string[] {
    return items.flatMap((item) => {
        if (item.kind === "terrain") return item.sprites.map((s) => `${String(s.tile.x)},${String(s.tile.y)}`);
        if (item.kind === "building") return [item.building.key];
        return [`s ${String(item.x)},${String(item.y)}`];
    });
}

describe("islandDrawOrder", () => {
    it("draws a tree in front of a building after it, and one behind before it", () => {
        const order = names(
            islandDrawOrder([ground(4, 4), ground(5, 5), ground(3, 3)], [{ key: "B", x: 4, y: 4, big: false }], []),
        );
        expect(order).toEqual(["3,3", "4,4", "B", "5,5"]);
    });

    it("draws a 2×2 building with the ground of its front tile, before the 1×1 buildings of that row", () => {
        // Anchored on (4, 5), it covers (4..5, 4..5); its front tile is (5, 5)
        const big = { key: "Big", x: 4, y: 5, big: true };
        const small = { key: "Small", x: 4, y: 6, big: false };
        const order = names(islandDrawOrder([ground(4, 5), ground(5, 5), ground(4, 6)], [big, small], []));
        expect(order).toEqual(["4,5", "5,5", "Big", "4,6", "Small"]);
    });

    it("draws the selection over its tile and under the tiles in front, or last when asked", () => {
        const terrain = [ground(4, 4), ground(5, 4), ground(5, 5)];
        expect(names(islandDrawOrder(terrain, [], [{ x: 4, y: 4 }]))).toEqual(["4,4", "s 4,4", "5,4", "5,5"]);
        expect(names(islandDrawOrder(terrain, [], [{ x: 4, y: 4 }], true))).toEqual(["4,4", "5,4", "5,5", "s 4,4"]);
    });

    it("groups the terrain pieces between two buildings into one run", () => {
        const items = islandDrawOrder(
            [ground(1, 1), ground(2, 2), ground(3, 3), ground(4, 4)],
            [{ key: "B", x: 2, y: 2, big: false }],
            [],
        );
        expect(items.map((i) => (i.kind === "terrain" ? i.sprites.length : i.kind))).toEqual([2, "building", 2]);
    });
});
