import { describe, expect, it } from "vitest";
import { fitScale, frameScale, viewportClass } from "../src/viewport.ts";

describe("viewportClass", () => {
    it("tells the desktop, the tablet and the phone by the width", () => {
        expect(viewportClass(1920)).toBe("desktop");
        expect(viewportClass(990)).toBe("desktop");
        expect(viewportClass(989)).toBe("tablet");
        expect(viewportClass(640)).toBe("tablet");
        expect(viewportClass(639)).toBe("phone");
        expect(viewportClass(360)).toBe("phone");
    });
});

describe("frameScale", () => {
    it("scales the frame to the width on a tablet only", () => {
        expect(frameScale(1280)).toBe(1);
        expect(frameScale(495)).toBe(1);
        expect(frameScale(792)).toBeCloseTo(0.8);
    });
});

describe("fitScale", () => {
    it("is 1 when the frame fits, else the smaller of the two ratios", () => {
        expect(fitScale(1920, 1080)).toBe(1);
        expect(fitScale(990, 650)).toBe(1);
        expect(fitScale(792, 900)).toBeCloseTo(0.8);
        expect(fitScale(1280, 325)).toBeCloseTo(0.5);
        expect(fitScale(396, 325)).toBeCloseTo(0.4);
    });
});
