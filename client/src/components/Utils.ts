import type { DataConstruct, GameInfo } from "@skywar/common";

/** Isometric tile size in pixels */
export const TILE_W = 60;
export const TILE_H = 30;

export namespace Utils {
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
     * @returns milliseconds until the construction ends (negative when overdue)
     */
    export function constructionTimeLeft(game: GameInfo, construction: DataConstruct, now = Date.now()): number {
        const endMs = game.attributes.startTime + construction.counter.end * game.attributes.tickDuration * 1000;
        return endMs - now;
    }

    export function toHHMMSS(ms: number): string {
        const total = Math.max(0, Math.floor(ms / 1000));
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor(total / 60) % 60;
        const seconds = total % 60;
        return `${hours}h ${minutes}m ${seconds}s`;
    }
}
