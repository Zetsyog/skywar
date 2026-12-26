/**
 * The island's ground as the original draws it (archive/client/jeu/src/inter/Isle.hx initLand): every land
 * tile is an mcDalle, a rock pillar under a ground tile, and every empty tile next to land an edge piece.
 * Positions come from the shapes' bounds in gfx.swf (tools/originalAssets), relative to the top-left
 * corner of the tile's diamond (iso.ts tileToPixelCoord).
 */
import { ISLAND_GRID_MAX, Tile, tileAt, type Grid } from "@skywar/common";
import { tileToPixelCoord } from "./components/iso.ts";

/** Something to draw: an image of client/public/assets, its top-left corner, and the part of it shown */
export interface TerrainSprite {
    /** The tile whose clip (mcDalle) it is part of, which decides when it is drawn (isleDepth.ts) */
    tile: { x: number; y: number };
    /** The rock under a land tile, its ground (grass, tree or geyser), or the edge piece of an empty tile */
    kind: "rock" | "ground" | "edge";
    path: string;
    x: number;
    y: number;
    /** First row of the image shown (the rows above are cut off) */
    cropTop: number;
    /** How far it is blended towards FOG_COLOR, from 0 to 1 */
    fog: number;
}

/** Col.setPercentColor(mc, 98 - (x + y) * 3, 0x8AA190): the back of the island fades into the sky */
export const FOG_COLOR = 0x8aa190;

/** The ground clip picks one of its 27 frames: plain grass most often, flowers and stones less */
const GRASS_FRAMES = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 3, 3, 4, 5, 6, 6, 6, 7, 7, 8];
/** How far each grass tile rises above the diamond: the ones with a tree or rocks are taller */
const GRASS_DY = [0, 0, -20, 0, -9, -15, 0, 0, 0];
/** The three geysers, and how far each one's plume rises above the tile */
const ETHER_DY = [-16, -12, -15];
const ROCK_VARIANTS = 4;
const ROCK_HEIGHT = 221;
/** The rock's top-left corner is 150 px above the tile's centre, which is 16 px below the diamond's top */
const ROCK_DY = 16 - 150;
/** mcDalle masks the rock above this line, 4.65 px under the tile's centre */
const ROCK_MASK_Y = 16 + 4.65;

/**
 * Edge pieces by the land around the empty tile (Isle.hx: frame 1 + 1 left, 2 top, 4 right, 8 bottom), each
 * with its variants: image id and offset
 */
const EDGES: Record<number, readonly (readonly [number, number, number])[]> = {
    1: [
        [994, 0, 0],
        [996, 0, 0],
        [998, 0, 0],
    ],
    2: [
        [1001, 20, 0],
        [1003, 29, 0],
        [1005, 19, 0],
    ],
    3: [[1008, 0, 0]],
    4: [
        [1010, 24, 11],
        [1012, 10, 5],
    ],
    5: [[1015, 0, 0]],
    6: [[1017, 24, 0]],
    7: [[1019, 0, 0]],
    8: [[1021, 0, 12]],
    9: [[1023, 0, 0]],
    10: [[1025, 0, 0]],
    11: [[1027, 0, 0]],
    12: [[1029, 0, 12]],
    13: [[1031, 0, 0]],
    14: [[1033, 0, 0]],
    15: [[1035, 0, 0]],
};
/** Left, top, right, bottom (Cs.DIR, looked up as x - dx, y - dy) */
const EDGE_NEIGHBOURS = [
    [-1, 0],
    [0, -1],
    [1, 0],
    [0, 1],
] as const;
/** The 8 tiles around one (Cs.FDIR) */
const AROUND = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
] as const;

/** @returns a generator of integers in [0, n), the same for the same seed (mulberry32) */
export function seededRandom(seed: number): (n: number) => number {
    let state = seed >>> 0;
    return (n) => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
    };
}

function isLand(grid: Grid, x: number, y: number): boolean {
    return tileAt(grid, x, y) !== Tile.EMPTY;
}

/**
 * @returns the sprites of the island's ground, in the original's drawing order (by column, then by row),
 * with the same random choices for the same seed
 */
export function terrainSprites(grid: Grid, seed: number): TerrainSprite[] {
    const random = seededRandom(seed);
    const out: TerrainSprite[] = [];
    for (let x = 0; x < ISLAND_GRID_MAX; x++) {
        for (let y = 0; y < ISLAND_GRID_MAX; y++) {
            const p = tileToPixelCoord(x, y);
            const fog = Math.max(0, 98 - (x + y) * 3) / 100;
            const tile = tileAt(grid, x, y);
            if (tile !== Tile.EMPTY) {
                // The rock hangs lower under the middle of the island
                const around = AROUND.filter(([dx, dy]) => isLand(grid, x + dx, y + dy)).length;
                const rock = random(ROCK_VARIANTS);
                const rockY = p.y + ROCK_DY + Math.max(0, around - 1) ** 2.2 * 2 + random(60) - 30;
                const cropTop = Math.max(0, Math.round(p.y + ROCK_MASK_Y - rockY));
                if (cropTop < ROCK_HEIGHT) {
                    out.push({
                        tile: { x, y },
                        kind: "rock",
                        path: `island/ground/rock_${String(rock)}.png`,
                        x: p.x,
                        y: rockY + cropTop,
                        cropTop,
                        fog,
                    });
                }
                if (tile === Tile.ETHER) {
                    const variant = random(ETHER_DY.length);
                    const dy = ETHER_DY[variant] ?? 0;
                    out.push({
                        tile: { x, y },
                        kind: "ground",
                        path: `island/ground/ether_${String(variant)}.png`,
                        x: p.x,
                        y: p.y + dy,
                        cropTop: 0,
                        fog,
                    });
                } else {
                    const grass = GRASS_FRAMES[random(GRASS_FRAMES.length)] ?? 0;
                    out.push({
                        tile: { x, y },
                        kind: "ground",
                        path: `island/ground/grass_${String(grass)}.png`,
                        x: p.x,
                        y: p.y + (GRASS_DY[grass] ?? 0),
                        cropTop: 0,
                        fog,
                    });
                }
                continue;
            }
            let frame = 0;
            EDGE_NEIGHBOURS.forEach(([dx, dy], i) => {
                if (isLand(grid, x + dx, y + dy)) frame += 2 ** i;
            });
            const variants = EDGES[frame];
            if (!variants) continue;
            const [image, dx, dy] = variants[variants.length > 1 ? random(variants.length) : 0] ??
                variants[0] ?? [0, 0, 0];
            out.push({
                tile: { x, y },
                kind: "edge",
                path: `island/border/${String(image)}.png`,
                x: p.x + dx,
                y: p.y + dy,
                cropTop: 0,
                fog,
            });
        }
    }
    return out;
}

/** @returns the key of a tile in the sets of tiles below */
export function tileKey(x: number, y: number): string {
    return `${String(x)},${String(y)}`;
}

/**
 * @returns the sprites with plain grass for the ground of every tile a building covers: no tree, flowers or geyser
 * shows through it (Isle.hx installBld: ground frame 1, smc frame 1). The other tiles keep what was drawn for them.
 */
export function clearUnderBuildings(sprites: readonly TerrainSprite[], covered: ReadonlySet<string>): TerrainSprite[] {
    return sprites.map((s) => {
        if (s.kind !== "ground" || !covered.has(tileKey(s.tile.x, s.tile.y))) return s;
        const p = tileToPixelCoord(s.tile.x, s.tile.y);
        return { ...s, path: "island/ground/grass_0.png", x: p.x, y: p.y + (GRASS_DY[0] ?? 0) };
    });
}
