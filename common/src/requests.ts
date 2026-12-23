import { z } from "zod";
import { BuildingType, ISLAND_GRID_MAX, ShipType } from "./data.ts";

const coordinate = z
    .number()
    .int()
    .min(0)
    .max(ISLAND_GRID_MAX - 1);

/**
 * Body of POST /game/:gid/build
 * Buildings require a tile, ships must not have one.
 */
export const BuildRequestSchema = z.discriminatedUnion("kind", [
    z.object({
        kind: z.literal("building"),
        islandId: z.number().int().min(0),
        type: z.enum(BuildingType),
        x: coordinate,
        y: coordinate,
    }),
    z.object({
        kind: z.literal("ship"),
        islandId: z.number().int().min(0),
        type: z.enum(ShipType),
    }),
]);

export type BuildRequest = z.infer<typeof BuildRequestSchema>;
export type BuildingBuildRequest = Extract<BuildRequest, { kind: "building" }>;
export type ShipBuildRequest = Extract<BuildRequest, { kind: "ship" }>;
