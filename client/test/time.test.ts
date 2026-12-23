import { describe, expect, it } from "vitest";
import { BuildingType, ShipType } from "@skywar/common";
import { constructionTimeLeft, formatDuration, yardTotalTime } from "../src/time.ts";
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

describe("yard total time", () => {
    const game = gameInfo({ startTime: 1_000_000, tickDuration: 5, currentTime: 2 });

    it("adds what is left of the head to the duration of every other item", () => {
        const yard = [
            yardItem(BuildingType.FARM, { started: true, counter: { start: 0, end: 10 } }),
            yardItem(ShipType.APICOPTER, { counter: { start: -1, end: 5 } }),
            yardItem(ShipType.APICOPTER, { counter: { start: -1, end: 5 } }),
        ];
        // 10 ticks left at the start time, then 6 + 6 ticks
        expect(yardTotalTime(game, yard, 1_000_000)).toBe(110_000);
    });

    it("counts a started item moved down the queue from now", () => {
        const yard = [
            yardItem(ShipType.APICOPTER, { counter: { start: -1, end: 3 } }),
            yardItem(BuildingType.FARM, { started: true, progress: 0.5, counter: { start: -3, end: 7 } }),
        ];
        expect(yardTotalTime(game, yard, 1_000_000)).toBe((4 + 5) * 5000);
    });

    it("is zero for an empty yard", () => {
        expect(yardTotalTime(game, [], 1_000_000)).toBe(0);
    });
});
