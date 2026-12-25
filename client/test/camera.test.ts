import { describe, expect, it } from "vitest";
import { followStep } from "../src/camera.ts";

const VIEW = { width: 800, height: 500, worldWidth: 2000, worldHeight: 2000 };
/** One frame of the original, at 40 fps */
const FRAME_MS = 25;

describe("following a fleet", () => {
    it("moves 30% of the way each frame, at most 100 px", () => {
        expect(followStep({ x: 1000, y: 1000 }, { x: 1100, y: 1000 }, VIEW, FRAME_MS)).toEqual({ x: 1030, y: 1000 });
        expect(followStep({ x: 1000, y: 1000 }, { x: 1000, y: 1600 }, VIEW, FRAME_MS)).toEqual({ x: 1000, y: 1030 });
    });

    it("reaches the target once it is under a pixel away", () => {
        expect(followStep({ x: 1000, y: 1000 }, { x: 1000.5, y: 999.5 }, VIEW, FRAME_MS)).toEqual({
            x: 1000.5,
            y: 999.5,
        });
    });

    it("keeps the view on the world", () => {
        // A target in the top left corner: the view stops when its edge reaches the world's
        let center = { x: 1000, y: 1000 };
        for (let i = 0; i < 200; i++) center = followStep(center, { x: 0, y: 0 }, VIEW, FRAME_MS);
        expect(center).toEqual({ x: 400, y: 250 });
    });

    it("centres a world smaller than the view", () => {
        const small = { ...VIEW, worldWidth: 600 };
        let center = { x: 1000, y: 1000 };
        for (let i = 0; i < 200; i++) center = followStep(center, { x: 0, y: 1000 }, small, FRAME_MS);
        expect(center.x).toBe(300);
    });
});
