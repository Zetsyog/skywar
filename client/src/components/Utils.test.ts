import { BuildingType, type DataConstruct, type GameInfo } from "@skywar/common";
import { describe, expect, it } from "vitest";
import { TILE_H, TILE_W, Utils } from "./Utils.ts";

describe("isometric coordinates", () => {
    it("maps the center of every tile back to that tile", () => {
        for (let x = 0; x < 40; x += 3) {
            for (let y = 0; y < 40; y += 3) {
                const p = Utils.tileToPixelCoord(x, y);
                expect(Utils.pixelToTileCoord(p.x + TILE_W / 2, p.y + TILE_H / 2)).toEqual({ x, y });
            }
        }
    });

    it("maps points near the diamond corners inside the tile", () => {
        const p = Utils.tileToPixelCoord(10, 12);
        expect(Utils.pixelToTileCoord(p.x + TILE_W / 2, p.y + 2)).toEqual({ x: 10, y: 12 }); // top
        expect(Utils.pixelToTileCoord(p.x + 4, p.y + TILE_H / 2)).toEqual({ x: 10, y: 12 }); // left
    });
});

describe("construction time", () => {
    const game = { attributes: { startTime: 1_000_000, tickDuration: 5 } } as GameInfo;

    it("converts ticks to milliseconds", () => {
        const construct: DataConstruct = { type: BuildingType.FARM, counter: { start: 0, end: 10 } };
        expect(Utils.constructionTimeLeft(game, construct, 1_000_000)).toBe(50_000);
        expect(Utils.constructionTimeLeft(game, construct, 1_020_000)).toBe(30_000);
    });

    it("formats durations", () => {
        expect(Utils.toHHMMSS(3_723_000)).toBe("1h 2m 3s");
        expect(Utils.toHHMMSS(-5)).toBe("0h 0m 0s");
    });
});
