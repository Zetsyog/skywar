import { describe, expect, it } from "vitest";
import { tintColor } from "../src/colors.ts";

describe("tintColor", () => {
    it("adds the colour minus 255 to each channel, as Col.setColor does", () => {
        // 0x66 + 0xe0 - 0xff = 0x47, 0x66 + 0xc3 - 0xff = 0x2a, 0x66 + 0x39 - 0xff < 0
        expect(tintColor(0x666666, 0xe0c339)).toBe(0x472a00);
    });

    it("leaves the base unchanged under white and clamps at both ends", () => {
        expect(tintColor(0x666666, 0xffffff)).toBe(0x666666);
        expect(tintColor(0x666666, 0x000000)).toBe(0x000000);
    });
});
