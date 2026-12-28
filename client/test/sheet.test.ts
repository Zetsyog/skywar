import { afterEach, describe, expect, it } from "vitest";
import { cycleSheetHeight, getSheetHeight, resetSheetHeight, sheetHeights, snapSheetHeight } from "../src/sheet.ts";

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

describe("snapSheetHeight", () => {
    it("rests at the size whose height is the closest", () => {
        // a 812px window: a peek of 88, half of 406, all of 728
        expect(sheetHeights(812)).toEqual({ peek: 88, half: 406, full: 728 });
        expect(snapSheetHeight(100, 812)).toBe("peek");
        expect(snapSheetHeight(300, 812)).toBe("half");
        expect(snapSheetHeight(600, 812)).toBe("full");
        expect(snapSheetHeight(5000, 812)).toBe("full");
    });
});
