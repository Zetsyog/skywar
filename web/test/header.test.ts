import { describe, expect, it } from "vitest";
import { counterDigits, visitBanner } from "../src/header.ts";

/** A Storage of its own for each test */
function storage(): Storage {
    const values = new Map<string, string>();
    return {
        get length() {
            return values.size;
        },
        clear: () => {
            values.clear();
        },
        getItem: (key) => values.get(key) ?? null,
        key: (i) => [...values.keys()][i] ?? null,
        removeItem: (key) => {
            values.delete(key);
        },
        setItem: (key, value) => {
            values.set(key, value);
        },
    };
}

describe("visitBanner", () => {
    it("picks a banner at random on the first page of a visit", () => {
        expect(visitBanner(storage(), () => 0)).toBe(1);
        expect(visitBanner(storage(), () => 0.99)).toBe(4);
    });

    it("keeps the same banner for the rest of the visit", () => {
        const visit = storage();
        expect(visitBanner(visit, () => 0.5)).toBe(3);
        expect(visitBanner(visit, () => 0)).toBe(3);
    });

    it("picks again when the kept banner is not one", () => {
        const visit = storage();
        visit.setItem("skywar.banner", "9");
        expect(visitBanner(visit, () => 0.3)).toBe(2);
    });
});

describe("counterDigits", () => {
    it("shows the balance on three digits", () => {
        expect(counterDigits(0)).toEqual({ digits: [0, 0, 0], more: false });
        expect(counterDigits(42)).toEqual({ digits: [0, 4, 2], more: false });
        expect(counterDigits(999)).toEqual({ digits: [9, 9, 9], more: false });
    });

    it("shows 999+ above 999", () => {
        expect(counterDigits(1500)).toEqual({ digits: [9, 9, 9], more: true });
    });
});
