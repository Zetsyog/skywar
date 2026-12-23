import { z } from "zod";
import { BuildingType, ISLAND_GRID_MAX, ShipType } from "./data.ts";

/** Most ships one order may queue (the original's MAX_UNITS) */
export const MAX_SHIP_ORDER = 99;

const coordinate = z
    .number()
    .int()
    .min(0)
    .max(ISLAND_GRID_MAX - 1);

const islandId = z.number().int().min(0);

/** Index in an island's yard */
const yardIndex = z.number().int().min(0);

/**
 * Body of POST /game/:gid/build
 * Buildings require a tile, ships must not have one. `count` queues several ships at once.
 */
export const BuildRequestSchema = z.discriminatedUnion("kind", [
    z.object({
        kind: z.literal("building"),
        islandId,
        type: z.enum(BuildingType),
        x: coordinate,
        y: coordinate,
    }),
    z.object({
        kind: z.literal("ship"),
        islandId,
        type: z.enum(ShipType),
        count: z.number().int().min(1).max(MAX_SHIP_ORDER).optional(),
    }),
]);

export type BuildRequest = z.infer<typeof BuildRequestSchema>;
export type BuildingBuildRequest = Extract<BuildRequest, { kind: "building" }>;
export type ShipBuildRequest = Extract<BuildRequest, { kind: "ship" }>;

/**
 * Body of POST /game/:gid/yard/cancel
 * With `group`, also cancels the not yet started ships of the same type queued right before and after it.
 */
export const YardCancelRequestSchema = z.object({
    islandId,
    index: yardIndex,
    group: z.boolean().optional(),
});

export type YardCancelRequest = z.infer<typeof YardCancelRequestSchema>;

/**
 * Body of POST /game/:gid/yard/swap: move the item at `index` to `dest`
 */
export const YardSwapRequestSchema = z.object({
    islandId,
    index: yardIndex,
    dest: yardIndex,
});

export type YardSwapRequest = z.infer<typeof YardSwapRequestSchema>;

/**
 * Body of POST /game/:gid/destroy: demolish the building covering a tile
 */
export const DemolishRequestSchema = z.object({
    islandId,
    x: coordinate,
    y: coordinate,
});

export type DemolishRequest = z.infer<typeof DemolishRequestSchema>;
