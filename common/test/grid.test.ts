import { describe, expect, it } from "vitest";
import {
    ISLAND_GRID_MAX,
    Tile,
    buildingFootprint,
    getGridCenterTile,
    getMinMaxGrid,
    inGrid,
    tileAt,
} from "../src/index.ts";

function grid(land: [number, number][] = []): Tile[][] {
    const g = Array.from({ length: ISLAND_GRID_MAX }, () => Array<Tile>(ISLAND_GRID_MAX).fill(Tile.EMPTY));
    for (const [x, y] of land) g[x]![y] = Tile.DIRT;
    return g;
}

describe("inGrid", () => {
    it("accepts the four corners", () => {
        const max = ISLAND_GRID_MAX - 1;
        for (const [x, y] of [
            [0, 0],
            [max, 0],
            [0, max],
            [max, max],
        ] as const) {
            expect(inGrid(x, y)).toBe(true);
        }
    });

    it("refuses coordinates outside the grid or not integers", () => {
        expect(inGrid(-1, 0)).toBe(false);
        expect(inGrid(0, ISLAND_GRID_MAX)).toBe(false);
        expect(inGrid(1.5, 2)).toBe(false);
        expect(inGrid(Number.NaN, 2)).toBe(false);
    });
});

describe("tileAt", () => {
    it("reads the tile at (x, y), indexed grid[x][y]", () => {
        const g = grid([[3, 7]]);
        expect(tileAt(g, 3, 7)).toBe(Tile.DIRT);
        expect(tileAt(g, 7, 3)).toBe(Tile.EMPTY);
    });

    it("treats coordinates outside the grid as void", () => {
        const g = grid([[0, 0]]);
        expect(tileAt(g, -1, 0)).toBe(Tile.EMPTY);
        expect(tileAt(g, 0, ISLAND_GRID_MAX)).toBe(Tile.EMPTY);
    });

    it("treats missing rows as void", () => {
        expect(tileAt([], 5, 5)).toBe(Tile.EMPTY);
    });
});

describe("buildingFootprint", () => {
    it("covers one tile for size 1", () => {
        expect(buildingFootprint(4, 6, 1)).toEqual([{ x: 4, y: 6 }]);
    });

    it("extends a size 2 building towards x+1 and y-1", () => {
        expect(buildingFootprint(4, 6, 2)).toEqual(
            expect.arrayContaining([
                { x: 4, y: 6 },
                { x: 5, y: 5 },
                { x: 4, y: 5 },
                { x: 5, y: 6 },
            ]),
        );
        expect(buildingFootprint(4, 6, 2)).toHaveLength(4);
    });
});

describe("grid bounds", () => {
    it("finds the bounding box of the land", () => {
        const g = grid([
            [10, 12],
            [14, 11],
            [12, 16],
        ]);
        expect(getMinMaxGrid(g)).toEqual({ min: { x: 10, y: 11 }, max: { x: 14, y: 16 } });
        expect(getGridCenterTile(g)).toEqual({ x: 12, y: 13 });
    });
});
