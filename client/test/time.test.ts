import { describe, expect, it } from "vitest";
import { BuildingType, ShipType } from "@skywar/common";
import {
    constructionTimeLeft,
    cycleProgress,
    formatDuration,
    formatShortDuration,
    yardTotalTime,
} from "../src/time.ts";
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

    it("leaves out the leading units that are zero in the short format", () => {
        expect(formatShortDuration(33_400)).toBe("33s");
        expect(formatShortDuration(2_685_000)).toBe("44m 45s");
        expect(formatShortDuration(3_723_000)).toBe("1h 02m 03s");
        expect(formatShortDuration(-5)).toBe("00s");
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

describe("cycleProgress", () => {
    const game = gameInfo({ startTime: 1_000_000, tickDuration: 5, cycleTicks: 4 });

    it("says how far the cycle has run and how long is left", () => {
        expect(cycleProgress(game, 1_000_000)).toEqual({ fraction: 0, msLeft: 20_000 });
        expect(cycleProgress(game, 1_005_000)).toEqual({ fraction: 0.25, msLeft: 15_000 });
    });

    it("starts again with each cycle", () => {
        expect(cycleProgress(game, 1_050_000)).toEqual({ fraction: 0.5, msLeft: 10_000 });
    });

    it("stays at the start before the game starts", () => {
        expect(cycleProgress(game, 900_000)).toEqual({ fraction: 0, msLeft: 20_000 });
    });
});
