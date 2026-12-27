import { describe, expect, it } from "vitest";
import { formatAge } from "../src/i18n.ts";

const NOW = Date.parse("2026-12-27T12:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe("formatAge", () => {
    it("says how long ago, in minutes, hours, then days", () => {
        expect(formatAge(ago(30_000), NOW)).toBe("this minute");
        expect(formatAge(ago(5 * 60_000), NOW)).toBe("5 min. ago");
        expect(formatAge(ago(3 * 3_600_000), NOW)).toBe("3 hr. ago");
        expect(formatAge(ago(2 * 86_400_000), NOW)).toBe("2 days ago");
    });

    it("takes a time a little ahead, from another clock, as now", () => {
        expect(formatAge(ago(-5_000), NOW)).toBe("this minute");
    });
});
