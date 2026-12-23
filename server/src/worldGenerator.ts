import seedrandom, { type PRNG } from "seedrandom";
import { ISLAND_GRID_MAX, ISLAND_NAMES, Tile, tileAt } from "@skywar/common";
import { getLogger } from "./logger.ts";
import { randInt, randSeed } from "./random.ts";
import type { GameConfig, Island } from "./state.ts";

const logger = getLogger("worldGenerator");

export interface GeneratedWorld {
    islands: Island[];
    mapWidth: number;
    mapHeight: number;
}

/** The four grid neighbours */
const DIRECTIONS = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
] as const;

/**
 * Generation context shared by the islands of one world: its own random
 * generator, the names not used yet, and the next island id.
 * Only lives while the world is generated; never part of the game state.
 */
interface IslandGenerator {
    rng: PRNG;
    availableNames: string[];
    /** How many times the name list was refilled (suffix of reused names) */
    nameRefill: number;
    nextId: number;
}

function createIslandGenerator(seed: string): IslandGenerator {
    return { rng: seedrandom(seed), availableNames: [...ISLAND_NAMES], nameRefill: 0, nextId: 0 };
}

function emptyGrid(): Tile[][] {
    return Array.from({ length: ISLAND_GRID_MAX }, () => Array<Tile>(ISLAND_GRID_MAX).fill(Tile.EMPTY));
}

/**
 * @returns whether land may grow on (x, y): a diamond-shaped region of the grid
 */
export function isInIslandShape(x: number, y: number): boolean {
    let ec = 9;
    if (x + y < 20) ec -= 20 - (x + y);
    return x + y > 13 && x - y < ec && x - y > -ec && x + y < 34;
}

/**
 * Port of archive/com/Cns.hx randomPos: seed.random(GRID_MAX) draws 0 to GRID_MAX - 1
 */
function randomPosInShape(rng: PRNG): { x: number; y: number } {
    for (;;) {
        const x = randInt(rng, 0, ISLAND_GRID_MAX - 1);
        const y = randInt(rng, 0, ISLAND_GRID_MAX - 1);
        if (isInIslandShape(x, y)) return { x, y };
    }
}

/**
 * Grow an island's land from its centre, with an occasional new growth point,
 * then turn 1 to 3 land tiles outside the centre into ether geysers.
 * Port of archive/com/Tools.hx buildIsle.
 */
export function generateIslandGrid(rng: PRNG, centerMin = 11, centerMax = 14): Tile[][] {
    const grid = emptyGrid();
    // seed.random(3) in the original: 0 to 2
    const type = randInt(rng, 0, 2);
    let landSize = 47 - type * 8;
    const near: [number, number][] = [];
    /** Land tiles, in the order they were placed */
    const land: [number, number][] = [];

    const first: [number, number][] = [];
    for (let x = centerMin; x < centerMax; x++) {
        for (let y = centerMin; y < centerMax; y++) {
            first.push([x, y]);
        }
    }

    while (landSize > 0) {
        let p: [number, number] | undefined;
        if (first.length > 0) {
            p = first.pop();
        } else {
            if (near.length === 0) break;
            p = near.splice(randInt(rng, 0, near.length - 1), 1)[0];
        }
        if (!p) break;
        const [px, py] = p;
        const column = grid[px];
        if (column && tileAt(grid, px, py) === Tile.EMPTY) {
            landSize--;
            column[py] = Tile.DIRT;
            land.push([px, py]);

            for (const [dx, dy] of DIRECTIONS) {
                const nx = px + dx;
                const ny = py + dy;
                if (isInIslandShape(nx, ny) && tileAt(grid, nx, ny) === Tile.EMPTY) {
                    near.push([nx, ny]);
                }
            }
        }

        // New growth point ("foyer" in the original): a 1 in 2 chance (seed.random(2) == 0), drawn on every
        // pass, even when the tile picked was already land
        if (randInt(rng, 0, 1) === 0 && (landSize === 30 || landSize === 45 || landSize === 50)) {
            const pos = randomPosInShape(rng);
            near.push([pos.x, pos.y]);
        }
    }
    // Ether sources: 1 + type geysers, never in the centre
    const candidates = land.filter(([x, y]) => !(x >= centerMin && x < centerMax && y >= centerMin && y < centerMax));
    for (let i = 0; i < 1 + type && candidates.length > 0; i++) {
        const [geyser] = candidates.splice(randInt(rng, 0, candidates.length - 1), 1);
        if (geyser) {
            const column = grid[geyser[0]];
            if (column) column[geyser[1]] = Tile.ETHER;
        }
    }
    return grid;
}

function nextIslandName(gen: IslandGenerator): string {
    if (gen.availableNames.length === 0) {
        gen.nameRefill++;
        gen.availableNames = ISLAND_NAMES.map((name) => `${name} ${gen.nameRefill.toString()}`);
    }
    const [name] = gen.availableNames.splice(randInt(gen.rng, 0, gen.availableNames.length - 1), 1);
    return name ?? "Unnamed island";
}

function generateIsland(gen: IslandGenerator, x: number, y: number): Island {
    const seed = randSeed(gen.rng);
    const name = nextIslandName(gen);
    return {
        id: gen.nextId++,
        seed,
        name,
        x,
        y,
        ownerId: null,
        grid: generateIslandGrid(gen.rng),
        yard: [],
        placedBuildings: [],
        ruins: [],
        fleet: null,
        population: 0,
        lastPopulationGainTick: 0,
        news: [],
    };
}

/**
 * Generate the islands of a new world. Deterministic for a given rng state.
 * Port of the original layout algorithm.
 */
export function generateWorld(rng: PRNG, config: GameConfig): GeneratedWorld {
    logger.info("generating world");

    // The per-island seed is unused, but drawing it keeps the rng sequence (and so every world) unchanged
    const list: { x: number; y: number; seed: string; range: number }[] = [
        { x: 0, y: 0, seed: randSeed(rng), range: 0 },
    ];
    const planetMax = config.MAX_ISLANDS * 2 + 1;

    const ray = 200;
    const tol = 35; // min dist between islands
    let to = 0;
    let maxRange = 2;
    while (list.length < planetMax) {
        const base = list[randInt(rng, 0, list.length - 1)];
        if (!base) throw new Error("randInt drew outside the island list");
        const a = rng.quick() * 6.28; // the original's approximation of 2π
        const x = base.x + Math.cos(a) * ray;
        const y = base.y + Math.sin(a) * ray;
        if (base.range < maxRange) {
            const fits = list.every((pl) => {
                const dist = Math.hypot(pl.x - x, pl.y - y);
                return !(Math.abs(dist - ray) > tol && dist < 300);
            });
            if (fits) {
                list.push({ x, y, seed: randSeed(rng), range: base.range + 1 });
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

    const gen = createIslandGenerator(randSeed(rng));
    const islands = list.map((pl) => generateIsland(gen, pl.x, pl.y));

    return { islands, mapWidth: ww, mapHeight: hh };
}
