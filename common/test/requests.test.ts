import { describe, expect, it } from "vitest";
import { BuildRequestSchema } from "../src/requests.ts";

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
