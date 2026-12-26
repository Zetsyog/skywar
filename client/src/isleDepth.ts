/**
 * The island's drawing order, as the original's: every tile is one clip holding its rock, its ground or edge piece,
 * its building and its selection, and the tiles are sorted by depth (archive/client/jeu/src/inter/Isle.hx
 * updateDepths, getDepth). So a tree in front of a building covers it, and the selection is over its own tile but
 * under the tiles in front.
 */
import { buildingDepth } from "./components/iso.ts";
import { tileKey, type TerrainSprite } from "./isleTerrain.ts";

/** A building, a planned one or a ruin, on its server anchor */
export interface DepthBuilding {
    x: number;
    y: number;
    /** 2×2: the original keeps it, and the ground of its front tile, on that front tile, (x + 1, y) */
    big: boolean;
}

export type DrawItem<B extends DepthBuilding> =
    /** Consecutive terrain pieces, drawn as one */
    | { kind: "terrain"; sprites: TerrainSprite[] }
    | { kind: "building"; building: B }
    | { kind: "selection"; x: number; y: number };

/** Inside a tile's clip: the ground (depth 1 and under), the building (DP_BAT), the selection (DP_SELECTION) */
const PART_TERRAIN = 0;
const PART_BUILDING = 1;
const PART_SELECTION = 2;

interface Keyed<B extends DepthBuilding> {
    depth: number;
    x: number;
    part: number;
    order: number;
    item: { kind: "sprite"; sprite: TerrainSprite } | Exclude<DrawItem<B>, { kind: "terrain" }>;
}

/** @returns the depth of a tile's clip (getDepth): (x + y) × 2, one less when it holds a 2×2 building */
function tileDepth(x: number, y: number, bigFronts: ReadonlySet<string>): number {
    return (x + y) * 2 - (bigFronts.has(tileKey(x, y)) ? 1 : 0);
}

/**
 * @returns what to draw, back to front: the terrain pieces grouped into runs between the buildings and selections.
 * Equal depths go left to right, then in the order they were given. With `selectionOnTop` (a change from the
 * original), the selections come last.
 */
export function islandDrawOrder<B extends DepthBuilding>(
    terrain: readonly TerrainSprite[],
    buildings: readonly B[],
    selections: readonly { x: number; y: number }[],
    selectionOnTop = false,
): DrawItem<B>[] {
    const bigFronts = new Set(buildings.filter((b) => b.big).map((b) => tileKey(b.x + 1, b.y)));
    const keyed: Keyed<B>[] = [];
    terrain.forEach((sprite, order) => {
        const { x, y } = sprite.tile;
        keyed.push({
            depth: tileDepth(x, y, bigFronts),
            x,
            part: PART_TERRAIN,
            order,
            item: { kind: "sprite", sprite },
        });
    });
    buildings.forEach((building, order) => {
        const front = building.big ? building.x + 1 : building.x;
        keyed.push({
            depth: buildingDepth(building.x, building.y, building.big),
            x: front,
            part: PART_BUILDING,
            order,
            item: { kind: "building", building },
        });
    });
    selections.forEach(({ x, y }, order) => {
        const depth = selectionOnTop ? Infinity : tileDepth(x, y, bigFronts);
        keyed.push({ depth, x, part: PART_SELECTION, order, item: { kind: "selection", x, y } });
    });
    keyed.sort((a, b) => a.depth - b.depth || a.x - b.x || a.part - b.part || a.order - b.order);

    const out: DrawItem<B>[] = [];
    for (const { item } of keyed) {
        if (item.kind !== "sprite") {
            out.push(item);
            continue;
        }
        const last = out.at(-1);
        if (last?.kind === "terrain") last.sprites.push(item.sprite);
        else out.push({ kind: "terrain", sprites: [item.sprite] });
    }
    return out;
}
