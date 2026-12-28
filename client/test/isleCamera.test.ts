import { describe, expect, it } from "vitest";
import type { StageSize } from "../src/frameFit.ts";
import { clampPan } from "../src/isleCamera.ts";

const stage: StageSize = { phone: true, portrait: true, width: 375, height: 812, scale: 1 };

describe("clampPan", () => {
    it("leaves a pan within the limit alone", () => {
        expect(clampPan(stage, { x: 100, y: -200 })).toEqual({ x: 100, y: -200 });
    });

    it("keeps the island's middle on the screen", () => {
        const far = clampPan(stage, { x: 5000, y: -5000 });
        expect(far.x).toBe(375 / 2);
        expect(far.y).toBe(-(812 - 80) / 2);
    });
});
