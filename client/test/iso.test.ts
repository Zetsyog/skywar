import { describe, expect, it } from "vitest";
import { TILE_H, TILE_W, pixelToTileCoord, tileToPixelCoord } from "../src/components/iso.ts";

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
