import { afterEach, describe, expect, it } from "vitest";
import { cycleSheetHeight, getSheetHeight, resetSheetHeight } from "../src/sheet.ts";

describe("cycleSheetHeight", () => {
    afterEach(resetSheetHeight);

    it("goes from half to all the room, to a peek, and back to half, and tells the stylesheet", () => {
        resetSheetHeight();
        const seen = [];
        for (let i = 0; i < 3; i++) {
            cycleSheetHeight();
            seen.push(getSheetHeight());
            expect(document.documentElement.dataset.sheet).toBe(getSheetHeight());
        }
        expect(seen).toEqual(["full", "peek", "half"]);
    });
});
