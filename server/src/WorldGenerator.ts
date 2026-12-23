import type seedrandom from "seedrandom";
import { getLogger } from "./logger.ts";
import { Utils } from "./Utils.ts";
import type { GameConfig } from "./GameLogic.ts";
import { IslandBuilder, type default as Island } from "./Island.ts";

const logger = getLogger("WorldGenerator");

export interface GeneratedWorld {
    islands: Island[];
    mapWidth: number;
    mapHeight: number;
}

export default class WorldGenerator {
    /**
     * Generate the islands of a new world. Deterministic for a given rng state.
     * Port of the original layout algorithm.
     */
    generate(rng: seedrandom.PRNG, config: GameConfig): GeneratedWorld {
        logger.info("generating world");

        // The per-island seed is unused, but drawing it keeps the rng sequence (and so every world) unchanged
        const list: { x: number; y: number; seed: string; range: number }[] = [
            { x: 0, y: 0, seed: Utils.randSeed(rng), range: 0 },
        ];
        const planetMax = config.MAX_ISLANDS * 2 + 1;

        const ray = 200;
        const tol = 35; // min dist between islands
        let to = 0;
        let maxRange = 2;
        while (list.length < planetMax) {
            const base = list[Utils.randInt(rng, 0, list.length - 1)]!;
            const a = rng.quick() * 6.28; // Math.PI * 2;
            const x = base.x + Math.cos(a) * ray;
            const y = base.y + Math.sin(a) * ray;
            if (base.range < maxRange) {
                const fits = list.every((pl) => {
                    const dist = Math.hypot(pl.x - x, pl.y - y);
                    return !(Math.abs(dist - ray) > tol && dist < 300);
                });
                if (fits) {
                    list.push({ x, y, seed: Utils.randSeed(rng), range: base.range + 1 });
                    to = 0;
                }
            }
            if (to++ > 180) {
                maxRange++;
            }
        }

        const margin = 80;
        let xMin = 0.0;
        let xMax = 0.0;
        let yMin = 0.0;
        let yMax = 0.0;
        for (const pl of list) {
            xMin = Math.min(xMin, pl.x);
            xMax = Math.max(xMax, pl.x);
            yMin = Math.min(yMin, pl.y);
            yMax = Math.max(yMax, pl.y);
        }
        let ww = Math.round(xMax + 2 * margin - xMin);
        let hh = Math.round(yMax + 2 * margin - yMin);
        let dw = 0.0;
        let dh = 0.0;
        if (ww < config.WORLD_WIDTH) dw = config.WORLD_WIDTH - ww;
        if (hh < config.WORLD_HEIGHT) dh = config.WORLD_HEIGHT - config.INTER_BH - hh;
        for (const pl of list) {
            pl.x += Math.round(dw * 0.5 + margin - xMin);
            pl.y += Math.round(dh * 0.5 + margin - yMin);
        }
        ww += Math.round(dw);
        hh += Math.round(dh);

        logger.debug("world size %dx%d, %d islands", ww, hh, list.length);

        const builder = new IslandBuilder(Utils.randSeed(rng));
        const islands = list.map((pl) => {
            const island = builder.generate(pl.x, pl.y);
            island.dirty = true;
            return island;
        });

        return { islands, mapWidth: ww, mapHeight: hh };
    }
}
