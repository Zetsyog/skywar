import { describe, expect, it } from "vitest";
import { TILE_H, TILE_W, buildingDepth, pixelToTileCoord, tileToPixelCoord } from "../src/components/iso.ts";

describe("isometric coordinates", () => {
    it("maps the center of every tile back to that tile", () => {
        for (let x = 0; x < 40; x += 3) {
            for (let y = 0; y < 40; y += 3) {
                const p = tileToPixelCoord(x, y);
                expect(pixelToTileCoord(p.x + TILE_W / 2, p.y + TILE_H / 2)).toEqual({ x, y });
            }
        }
    });

    it("maps points near the diamond corners inside the tile", () => {
        const p = tileToPixelCoord(10, 12);
        expect(pixelToTileCoord(p.x + TILE_W / 2, p.y + 2)).toEqual({ x: 10, y: 12 }); // top
        expect(pixelToTileCoord(p.x + 4, p.y + TILE_H / 2)).toEqual({ x: 10, y: 12 }); // left
    });
});

describe("building depth", () => {
    it("draws a 2×2 building after the buildings behind its tiles and before those in front", () => {
        // A fort at (13,13) covers (13,12), (14,12), (13,13) and (14,13)
        const fort = { x: 13, y: 13, big: true };
        const behind = [
            { x: 14, y: 11, big: false },
            { x: 12, y: 13, big: false },
            // beside its left and right tiles: the original draws them first
            { x: 12, y: 14, big: false },
            { x: 15, y: 11, big: false },
        ];
        const inFront = [
            { x: 15, y: 12, big: false },
            { x: 16, y: 12, big: false },
            { x: 13, y: 14, big: false },
        ];
        const depth = (b: { x: number; y: number; big: boolean }) => buildingDepth(b.x, b.y, b.big);
        for (const b of behind) expect(depth(b)).toBeLessThan(depth(fort));
        for (const b of inFront) expect(depth(b)).toBeGreaterThan(depth(fort));
    });
});
