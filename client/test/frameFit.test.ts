import { afterEach, describe, expect, it, vi } from "vitest";
import { boardZoom, fitFrame, getFrameScale, getStageSize } from "../src/frameFit.ts";

function windowOf(width: number, height: number) {
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(width);
    vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(height);
}

describe("fitFrame", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it("leaves the frame alone in a window that holds it", () => {
        windowOf(1280, 800);
        fitFrame();
        expect(getFrameScale()).toBe(1);
        expect(document.documentElement.style.getPropertyValue("--frame-scale")).toBe("1");
    });

    it("scales it down to the width of a tablet, or to the height of a short window", () => {
        windowOf(792, 900);
        fitFrame();
        expect(getFrameScale()).toBeCloseTo(0.8);
        expect(Number(document.documentElement.style.getPropertyValue("--frame-scale"))).toBeCloseTo(0.8);

        windowOf(1280, 325);
        fitFrame();
        expect(getFrameScale()).toBeCloseTo(0.5);
    });
});

describe("fitFrame on a phone", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        document.documentElement.classList.remove("phone", "portrait");
    });

    it("drops the frame on a narrow window and tells the stylesheet", () => {
        windowOf(375, 812);
        fitFrame();
        expect(getStageSize()).toMatchObject({ phone: true, portrait: true, width: 375, height: 812, scale: 1 });
        expect(document.documentElement.classList.contains("phone")).toBe(true);
        expect(document.documentElement.classList.contains("portrait")).toBe(true);
    });

    it("treats a short touch window as a phone held sideways, but not a short desktop window", () => {
        windowOf(844, 390);
        vi.stubGlobal("matchMedia", () => ({ matches: true }));
        fitFrame();
        expect(getStageSize()).toMatchObject({ phone: true, portrait: false, width: 844, height: 390 });

        vi.stubGlobal("matchMedia", () => ({ matches: false }));
        fitFrame();
        expect(getStageSize().phone).toBe(false);
        expect(getStageSize().width).toBe(800);
    });
});

describe("boardZoom", () => {
    it("zooms the boards' 10px text to 14px, less where the board would not fit", () => {
        expect(boardZoom(375, true)).toBeCloseTo(1.4);
        expect(boardZoom(320, true)).toBeCloseTo(312 / 243);
        expect(boardZoom(812, false)).toBeCloseTo(1.4);
        expect(boardZoom(400, false)).toBeCloseTo(200 / 243);
    });
});
