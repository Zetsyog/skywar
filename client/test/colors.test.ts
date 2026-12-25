import { describe, expect, it } from "vitest";
import { tintColor } from "../src/colors.ts";

describe("tintColor", () => {
    it("adds the colour minus 255 to each channel, as Col.setColor does", () => {
        // The band of screenshot 02 under 0xff72f1: 0x66 + 0xff - 0xff, 0x66 + 0x72 - 0xff < 0, 0x66 + 0xf1 - 0xff
        expect(tintColor(0x666666, 0xff72f1)).toBe(0x660058);
    });

    it("leaves the base unchanged under white and clamps at both ends", () => {
        expect(tintColor(0x666666, 0xffffff)).toBe(0x666666);
        expect(tintColor(0x666666, 0x000000)).toBe(0x000000);
    });
});
