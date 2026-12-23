import { createHash } from "node:crypto";
import seedrandom from "seedrandom";
import { describe, expect, it } from "vitest";
import { ISLAND_GRID_MAX, Tile } from "@skywar/common";
import { createConfig } from "../src/state.ts";
import { generateIslandGrid, generateWorld, isInIslandShape } from "../src/worldGenerator.ts";

function summary(seed: string) {
    const world = generateWorld(seedrandom(seed), createConfig());
    return {
        size: [world.mapWidth, world.mapHeight],
        islands: world.islands.map((i) => [i.name, Math.round(i.x), Math.round(i.y), i.grid.flat().join("")]),
    };
}

describe("world generation", () => {
    it("is deterministic for a seed", () => {
        expect(summary("skywardabest")).toEqual(summary("skywardabest"));
    });

    it("differs between seeds", () => {
        expect(summary("a")).not.toEqual(summary("b"));
    });

    it("generates exactly the same world as before for the default seed", () => {
        // Guards refactors of the generator: any change to the rng sequence or the algorithm changes this hash.
        // Update it only for an intended change of world generation.
        const world = generateWorld(seedrandom("skywardabest"), createConfig());
        const hash = createHash("sha256").update(JSON.stringify(world)).digest("hex");
        expect(hash).toMatchInlineSnapshot(`"c88d442155814a53ff5f499abcfeaa8ec67ded8a174cba800846670bc32fb83f"`);
    });

    it("creates MAX_ISLANDS * 2 + 1 islands with unique names", () => {
        const world = generateWorld(seedrandom("names"), createConfig());
        expect(world.islands).toHaveLength(17);
        expect(new Set(world.islands.map((i) => i.name)).size).toBe(17);
    });

    it("grows land only inside the island shape", () => {
        const world = generateWorld(seedrandom("shape"), createConfig());
        // The 3×3 centre is seeded directly; every other land tile must be inside the shape
        const isCentre = (x: number, y: number) => x >= 11 && x < 14 && y >= 11 && y < 14;
        const outside: string[] = [];
        for (const island of world.islands) {
            expect(island.grid).toHaveLength(ISLAND_GRID_MAX);
            island.grid.forEach((column, x) => {
                expect(column).toHaveLength(ISLAND_GRID_MAX);
                column.forEach((tile, y) => {
                    if (tile !== Tile.EMPTY && !isCentre(x, y) && !isInIslandShape(x, y)) {
                        outside.push(`island ${island.id} (${x}, ${y})`);
                    }
                });
            });
        }
        expect(outside).toEqual([]);
    });

    it("gives every island between 31 and 47 land tiles", () => {
        // landSize = 47 - type * 8 with type in [0, 2]
        const rng = seedrandom("sizes");
        for (let i = 0; i < 50; i++) {
            const land = generateIslandGrid(rng)
                .flat()
                .filter((t) => t !== Tile.EMPTY).length;
            expect(land).toBeGreaterThanOrEqual(31);
            expect(land).toBeLessThanOrEqual(47);
        }
    });

    it("puts 1 to 3 ether geysers on every island, on land outside the centre", () => {
        const rng = seedrandom("geysers");
        const counts = new Set<number>();
        for (let i = 0; i < 50; i++) {
            const grid = generateIslandGrid(rng);
            const geysers: [number, number][] = [];
            grid.forEach((column, x) => {
                column.forEach((tile, y) => {
                    if (tile === Tile.ETHER) geysers.push([x, y]);
                });
            });
            counts.add(geysers.length);
            for (const [x, y] of geysers) {
                expect(x >= 11 && x < 14 && y >= 11 && y < 14).toBe(false);
            }
        }
        // 1 + type, with type in [0, 2]
        expect([...counts].sort()).toEqual([1, 2, 3]);
    });

    it("numbers islands from 0, unowned and empty", () => {
        const world = generateWorld(seedrandom("ids"), createConfig());
        expect(world.islands.map((i) => i.id)).toEqual(world.islands.map((_, index) => index));
        for (const island of world.islands) {
            expect(island.ownerId).toBeNull();
            expect(island.yard).toEqual([]);
            expect(island.placedBuildings).toEqual([]);
            expect(island.population).toBe(0);
        }
    });

    it("places every island inside the map", () => {
        const world = generateWorld(seedrandom("bounds"), createConfig());
        for (const island of world.islands) {
            expect(island.x).toBeGreaterThanOrEqual(0);
            expect(island.y).toBeGreaterThanOrEqual(0);
            expect(island.x).toBeLessThanOrEqual(world.mapWidth);
            expect(island.y).toBeLessThanOrEqual(world.mapHeight);
        }
    });

    it("reuses names with a number once every name is taken", () => {
        const world = generateWorld(seedrandom("many"), createConfig({ MAX_ISLANDS: 15 }));
        const names = world.islands.map((i) => i.name);
        expect(names).toHaveLength(31);
        expect(new Set(names).size).toBe(31);
        expect(names.filter((n) => n.endsWith(" 1"))).toHaveLength(31 - 24);
    });
});
