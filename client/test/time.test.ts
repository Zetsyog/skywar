import { describe, expect, it } from "vitest";
import { BuildingType } from "@skywar/common";
import { constructionTimeLeft, formatDuration } from "../src/time.ts";
import { construct as yardItem, gameInfo } from "./fixtures.ts";

describe("construction time", () => {
    const game = gameInfo({ startTime: 1_000_000, tickDuration: 5 });

    it("converts ticks to milliseconds", () => {
        const construct = yardItem(BuildingType.FARM, { started: true, counter: { start: 0, end: 10 } });
        expect(constructionTimeLeft(game, construct, 1_000_000)).toBe(50_000);
        expect(constructionTimeLeft(game, construct, 1_020_000)).toBe(30_000);
    });

    it("formats durations as hours, minutes and seconds", () => {
        expect(formatDuration(3_723_000)).toBe("1h 2m 3s");
    });

    it("shows negative durations as zero", () => {
        expect(formatDuration(-5)).toBe("0h 0m 0s");
    });
});
