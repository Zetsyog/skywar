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
