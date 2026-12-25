/** Isometric tile size in pixels */
export const TILE_W = 60;
export const TILE_H = 30;

/**
 * Top-left corner of the sprite box of tile (x, y)
 */
export function tileToPixelCoord(x: number, y: number): { x: number; y: number } {
    return {
        x: (TILE_W / 2) * (x - y),
        y: (TILE_H / 2) * (x + y),
    };
}

/**
 * Inverse of tileToPixelCoord: tile whose diamond contains the pixel
 */
export function pixelToTileCoord(px: number, py: number): { x: number; y: number } {
    const u = (px - TILE_W / 2) / (TILE_W / 2); // x - y
    const v = py / (TILE_H / 2); // x + y
    return {
        x: Math.floor((v + u) / 2),
        y: Math.floor((v - u) / 2),
    };
}

/**
 * @returns the drawing order of a building anchored on tile (x, y): lower first. A 2×2 building, which covers
 * x..x+1 and y−1..y, goes just before the 1×1 buildings of its anchor's row (archive/client/jeu/src/inter/Isle.hx
 * getDepth)
 */
export function buildingDepth(x: number, y: number, big: boolean): number {
    return (x + y) * 2 - (big ? 1 : 0);
}

/** Sorts buildings back to front, by their depth, then left to right so that the order stays the same */
export function compareBuildingDepth(
    a: { x: number; y: number; big: boolean },
    b: { x: number; y: number; big: boolean },
): number {
    return buildingDepth(a.x, a.y, a.big) - buildingDepth(b.x, b.y, b.big) || a.x - b.x;
}
