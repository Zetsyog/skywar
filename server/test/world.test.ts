import { describe, expect, it } from "vitest";
import seedrandom from "seedrandom";
import { createConfig } from "../src/state.ts";
import { generateWorld } from "../src/WorldGenerator.ts";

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

    it("creates MAX_ISLANDS * 2 + 1 islands with unique names", () => {
        const world = generateWorld(seedrandom("names"), createConfig());
        expect(world.islands).toHaveLength(17);
        expect(new Set(world.islands.map((i) => i.name)).size).toBe(17);
    });
});
