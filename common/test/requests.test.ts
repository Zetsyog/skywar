import { describe, expect, it } from "vitest";
import {
    BuildRequestSchema,
    DemolishRequestSchema,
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
