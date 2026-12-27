import { z } from "zod";
import {
    BuildingBuildRequestSchema,
    ChatWriteRequestSchema,
    DemolishRequestSchema,
    DestroyUnitsRequestSchema,
    DropRequestSchema,
    EnableTechnologyRequestSchema,
    JoinRequestSchema,
    ResearchModelsRequestSchema,
    ResearchOrderRequestSchema,
    ResearchSwapRequestSchema,
    SettleRequestSchema,
    ShipBuildRequestSchema,
    TravelOptionsSchema,
    TravelRequestSchema,
    YardCancelRequestSchema,
    YardSwapRequestSchema,
} from "./requests.ts";

const travelId = z.number().int().min(0);

/**
 * Every change a player makes to a game, as data: one variant per request that changes a game, tagged by `kind`.
 * The engine applies them with `applyOrder`. Each variant reuses the fields of its request body, so an order is
 * valid exactly when its request is.
 */
export const OrderSchema = z.discriminatedUnion("kind", [
    JoinRequestSchema.extend({ kind: z.literal("join") }),
    SettleRequestSchema.extend({ kind: z.literal("settle") }),
    ResearchOrderRequestSchema.extend({ kind: z.literal("setResearch") }),
    ResearchSwapRequestSchema.extend({ kind: z.literal("swapResearch") }),
    ResearchModelsRequestSchema.extend({ kind: z.literal("saveResearchModels") }),
    EnableTechnologyRequestSchema.extend({ kind: z.literal("enableTechnology") }),
    // `time` is the server's clock when the message came, so the order replays the same
    ChatWriteRequestSchema.extend({ kind: z.literal("writeChat"), time: z.number().int().min(0) }),
    z.object({ kind: z.literal("giveUp") }),
    // Before the game starts: its creator starts it with the players it has, or cancels it; another player leaves
    z.object({ kind: z.literal("startEarly") }),
    z.object({ kind: z.literal("cancelGame") }),
    z.object({ kind: z.literal("leaveGame") }),
    BuildingBuildRequestSchema.extend({ kind: z.literal("buildBuilding") }),
    ShipBuildRequestSchema.extend({ kind: z.literal("buildShip") }),
    YardCancelRequestSchema.extend({ kind: z.literal("cancelProduction") }),
    YardSwapRequestSchema.extend({ kind: z.literal("swapProduction") }),
    DemolishRequestSchema.extend({ kind: z.literal("demolish") }),
    TravelRequestSchema.extend({ kind: z.literal("sendTravel") }),
    z.object({ kind: z.literal("modifyTravel"), travelId, options: TravelOptionsSchema }),
    z.object({ kind: z.literal("cancelTravel"), travelId }),
    DropRequestSchema.extend({ kind: z.literal("dropColonists") }),
    DestroyUnitsRequestSchema.extend({ kind: z.literal("destroyUnits") }),
]);

export type Order = z.infer<typeof OrderSchema>;

export type OrderKind = Order["kind"];
