import { createHash } from "node:crypto";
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

    it("generates exactly the same world as before for the default seed", () => {
        // Guards refactors of the generator: any change to the rng sequence or the algorithm changes this hash.
        // Update it only for an intended change of world generation.
        const world = generateWorld(seedrandom("skywardabest"), createConfig());
        const hash = createHash("sha256").update(JSON.stringify(world)).digest("hex");
        expect(hash).toMatchInlineSnapshot(`"e95b466ae0f0a9d2da3dfeb326992685cfe910abcf03ced39ba0f087fcea3c56"`);
    });

    it("creates MAX_ISLANDS * 2 + 1 islands with unique names", () => {
        const world = generateWorld(seedrandom("names"), createConfig());
        expect(world.islands).toHaveLength(17);
        expect(new Set(world.islands.map((i) => i.name)).size).toBe(17);
    });
});
