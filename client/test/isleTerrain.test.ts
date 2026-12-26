import { describe, expect, it } from "vitest";
import { ISLAND_GRID_MAX, Tile } from "@skywar/common";
import { tileToPixelCoord } from "../src/components/iso.ts";
import { clearUnderBuildings, seededRandom, terrainSprites, tileKey } from "../src/isleTerrain.ts";

function grid(land: [number, number, Tile?][]): Tile[][] {
    const g = Array.from({ length: ISLAND_GRID_MAX }, () => Array<Tile>(ISLAND_GRID_MAX).fill(Tile.EMPTY));
    for (const [x, y, tile] of land) g[x]![y] = tile ?? Tile.DIRT;
    return g;
}

describe("terrainSprites", () => {
    it("draws a rock and a ground tile on land, and an edge piece on each empty side", () => {
        const sprites = terrainSprites(grid([[20, 20]]), 1);
        expect(sprites.filter((s) => s.path.startsWith("island/ground/rock_"))).toHaveLength(1);
        expect(sprites.filter((s) => s.path.startsWith("island/ground/grass_"))).toHaveLength(1);
        expect(sprites.filter((s) => s.path.startsWith("island/border/"))).toHaveLength(4);
    });

    it("picks the edge piece from the land around the empty tile", () => {
        const sprites = terrainSprites(grid([[20, 20]]), 1);
        const at = (x: number, y: number) => {
            const p = tileToPixelCoord(x, y);
            return sprites.find(
                (s) => s.path.startsWith("island/border/") && Math.abs(s.x - p.x) <= 30 && Math.abs(s.y - p.y) <= 15,
            );
        };
        // Land on the left of (21, 20): one of the three variants, on the tile's corner
        expect(at(21, 20)?.path).toMatch(/island\/border\/(994|996|998)\.png/);
        // Land under (20, 19): the bottom edge, 12 px down
        expect(at(20, 19)).toMatchObject({ path: "island/border/1021.png", y: tileToPixelCoord(20, 19).y + 12 });
    });

    it("shows only the part of the rock under its tile, and lower in the middle of the island", () => {
        const land: [number, number][] = [];
        for (let x = 18; x <= 22; x++) for (let y = 18; y <= 22; y++) land.push([x, y]);
        const sprites = terrainSprites(grid(land), 3);
        const rocks = sprites.filter((s) => s.path.startsWith("island/ground/rock_"));
        const middle = tileToPixelCoord(20, 20);
        const rock = rocks.find((s) => s.x === middle.x && Math.abs(s.y - middle.y - 20.65) < 1);
        expect(rock).toBeDefined();
        // Surrounded by land, the rock is pushed down about 145 px, so little of its top is cut off
        expect(rock!.cropTop).toBeLessThan(45);
    });

    it("fades the back of the island", () => {
        const sprites = terrainSprites(
            grid([
                [10, 10],
                [20, 20],
            ]),
            1,
        );
        const ground = sprites.filter((s) => s.path.startsWith("island/ground/grass_"));
        expect(ground.map((s) => s.fog)).toEqual([0.38, 0]);
    });

    it("draws a geyser on ether", () => {
        const sprites = terrainSprites(grid([[20, 20, Tile.ETHER]]), 1);
        expect(sprites.some((s) => /island\/ground\/ether_[0-2]\.png/.test(s.path))).toBe(true);
        expect(sprites.some((s) => s.path.startsWith("island/ground/grass_"))).toBe(false);
    });

    it("is the same for the same seed", () => {
        const land: [number, number][] = [
            [20, 20],
            [21, 20],
            [20, 21],
        ];
        expect(terrainSprites(grid(land), 7)).toEqual(terrainSprites(grid(land), 7));
    });
});

describe("seededRandom", () => {
    it("stays in [0, n)", () => {
        const random = seededRandom(42);
        for (let i = 0; i < 1000; i++) {
            const n = random(27);
            expect(n).toBeGreaterThanOrEqual(0);
            expect(n).toBeLessThan(27);
        }
    });
});

describe("clearUnderBuildings", () => {
    it("puts plain grass under the buildings only, keeping the rest and its order", () => {
        const land = grid([
            [20, 20],
            [21, 20, Tile.ETHER],
            [22, 20],
        ]);
        const sprites = terrainSprites(land, 7);
        const cleared = clearUnderBuildings(sprites, new Set([tileKey(21, 20)]));
        expect(cleared).toHaveLength(sprites.length);
        const groundAt = (list: typeof sprites, x: number) => list.find((s) => s.kind === "ground" && s.tile.x === x);
        expect(groundAt(cleared, 21)).toMatchObject({
            path: "island/ground/grass_0.png",
            y: tileToPixelCoord(21, 20).y,
        });
        expect(groundAt(cleared, 20)).toBe(groundAt(sprites, 20));
        expect(cleared.filter((s) => s.kind !== "ground")).toEqual(sprites.filter((s) => s.kind !== "ground"));
    });
});
