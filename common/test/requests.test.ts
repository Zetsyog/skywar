import { describe, expect, it } from "vitest";
import { BuildingCategory } from "../src/data.ts";
import {
    BuildRequestSchema,
    DemolishRequestSchema,
    DestroyUnitsRequestSchema,
    DropRequestSchema,
    MAX_UNITS,
    TravelOptionsSchema,
    TravelRequestSchema,
    YardCancelRequestSchema,
    YardSwapRequestSchema,
} from "../src/requests.ts";

describe("BuildRequestSchema", () => {
    it("accepts a building at coordinate 0", () => {
        const r = BuildRequestSchema.safeParse({ kind: "building", islandId: 0, type: "farm", x: 0, y: 0 });
        expect(r.success).toBe(true);
    });

    it("requires coordinates for buildings", () => {
        expect(BuildRequestSchema.safeParse({ kind: "building", islandId: 0, type: "farm" }).success).toBe(false);
    });

    it("rejects out of grid coordinates and unknown types", () => {
        expect(BuildRequestSchema.safeParse({ kind: "building", islandId: 0, type: "farm", x: 40, y: 0 }).success).toBe(
            false,
        );
        expect(BuildRequestSchema.safeParse({ kind: "ship", islandId: 0, type: "farm" }).success).toBe(false);
    });

    it("accepts a ship order", () => {
        expect(BuildRequestSchema.safeParse({ kind: "ship", islandId: 2, type: "apicopter" }).success).toBe(true);
    });
});

describe("ship count", () => {
    it("accepts 1 to 99 ships in one order", () => {
        const order = { kind: "ship", islandId: 0, type: "apicopter" };
        expect(BuildRequestSchema.safeParse({ ...order, count: 99 }).success).toBe(true);
        expect(BuildRequestSchema.safeParse({ ...order, count: 0 }).success).toBe(false);
        expect(BuildRequestSchema.safeParse({ ...order, count: 100 }).success).toBe(false);
        expect(BuildRequestSchema.safeParse({ ...order, count: 2.5 }).success).toBe(false);
    });
});

describe("yard and demolish requests", () => {
    it("validates a cancel", () => {
        expect(YardCancelRequestSchema.safeParse({ islandId: 0, index: 2 }).success).toBe(true);
        expect(YardCancelRequestSchema.safeParse({ islandId: 0, index: 2, group: true }).success).toBe(true);
        expect(YardCancelRequestSchema.safeParse({ islandId: 0, index: -1 }).success).toBe(false);
    });

    it("validates a swap", () => {
        expect(YardSwapRequestSchema.safeParse({ islandId: 0, index: 2, dest: 0 }).success).toBe(true);
        expect(YardSwapRequestSchema.safeParse({ islandId: 0, index: 2 }).success).toBe(false);
    });

    it("validates a demolish", () => {
        expect(DemolishRequestSchema.safeParse({ islandId: 0, x: 39, y: 0 }).success).toBe(true);
        expect(DemolishRequestSchema.safeParse({ islandId: 0, x: 40, y: 0 }).success).toBe(false);
    });
});

describe("TravelRequestSchema", () => {
    const options = { oneShot: true, autoColonize: false, priorities: [BuildingCategory.DEFENSE] };

    it("accepts units, a destination and options", () => {
        expect(TravelRequestSchema.safeParse({ islandId: 0, units: [3, 4], destId: 2, options }).success).toBe(true);
    });

    it("rejects no unit, too many units and missing options", () => {
        expect(TravelRequestSchema.safeParse({ islandId: 0, units: [], destId: 2, options }).success).toBe(false);
        const many = Array.from({ length: MAX_UNITS + 1 }, (_, i) => i);
        expect(TravelRequestSchema.safeParse({ islandId: 0, units: many, destId: 2, options }).success).toBe(false);
        expect(TravelRequestSchema.safeParse({ islandId: 0, units: [1], destId: 2 }).success).toBe(false);
    });

    it("rejects unknown and repeated priorities", () => {
        expect(TravelOptionsSchema.safeParse({ ...options, priorities: [42] }).success).toBe(false);
        expect(
            TravelOptionsSchema.safeParse({ ...options, priorities: [BuildingCategory.FOOD, BuildingCategory.FOOD] })
                .success,
        ).toBe(false);
    });
});

describe("DropRequestSchema and DestroyUnitsRequestSchema", () => {
    it("take a list of unit ids", () => {
        expect(DropRequestSchema.safeParse({ islandId: 1, units: [7] }).success).toBe(true);
        expect(DropRequestSchema.safeParse({ islandId: 1, units: [-1] }).success).toBe(false);
        expect(DestroyUnitsRequestSchema.safeParse({ units: [7, 8] }).success).toBe(true);
        expect(DestroyUnitsRequestSchema.safeParse({ units: [1.5] }).success).toBe(false);
    });
});
