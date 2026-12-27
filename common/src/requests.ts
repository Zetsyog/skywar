import { z } from "zod";
import { BuildingCategory, BuildingType, ISLAND_GRID_MAX, Race, ShipType, Technology } from "./data.ts";
import { MAX_RESEARCH_MODELS } from "./rules/technologies.ts";

/** Most units a player may have (the original's MAX_UNITS) */
export const MAX_UNITS = 99;

/** Most ships one order may queue */
export const MAX_SHIP_ORDER = MAX_UNITS;

const coordinate = z
    .number()
    .int()
    .min(0)
    .max(ISLAND_GRID_MAX - 1);

const islandId = z.number().int().min(0);

/** A yard item, by the id the island view gives it: its place in the yard changes as items finish */
const yardId = z.number().int().min(0);

/** The fields of a building order: the island and the tile */
const BuildingOrderFields = {
    islandId,
    type: z.enum(BuildingType),
    x: coordinate,
    y: coordinate,
};

/** The fields of a ship order: the island, and how many ships */
const ShipOrderFields = {
    islandId,
    type: z.enum(ShipType),
    count: z.number().int().min(1).max(MAX_SHIP_ORDER).optional(),
};

/** A building order without its `kind`, as the Order union takes it */
export const BuildingBuildRequestSchema = z.object(BuildingOrderFields);

/** A ship order without its `kind`, as the Order union takes it */
export const ShipBuildRequestSchema = z.object(ShipOrderFields);

/**
 * Body of POST /game/:gid/build
 * Buildings require a tile, ships must not have one. `count` queues several ships at once.
 */
export const BuildRequestSchema = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("building"), ...BuildingOrderFields }),
    z.object({ kind: z.literal("ship"), ...ShipOrderFields }),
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
    id: yardId,
    group: z.boolean().optional(),
});

export type YardCancelRequest = z.infer<typeof YardCancelRequestSchema>;

/**
 * Body of POST /game/:gid/yard/swap: move the item `id` to the place of the item `destId`
 */
export const YardSwapRequestSchema = z.object({
    islandId,
    id: yardId,
    destId: yardId,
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

const unitId = z.number().int().min(0);

/** Units given in one order: at least one, at most the most units a player may have */
const unitIds = z.array(unitId).min(1).max(MAX_UNITS);

/**
 * What a fleet does when it arrives. `priorities` lists building categories, each once.
 */
export const TravelOptionsSchema = z.object({
    oneShot: z.boolean(),
    autoColonize: z.boolean(),
    priorities: z
        .array(z.enum(BuildingCategory))
        .refine((list) => new Set(list).size === list.length, "each category may appear once"),
});

/**
 * Body of POST /game/:gid/travel: send units from an island to another
 */
export const TravelRequestSchema = z.object({
    islandId,
    units: unitIds,
    destId: islandId,
    options: TravelOptionsSchema,
});

export type TravelRequest = z.infer<typeof TravelRequestSchema>;

/**
 * Body of POST /game/:gid/drop: land colonists on the free island where they stand
 */
export const DropRequestSchema = z.object({
    islandId,
    units: unitIds,
});

export type DropRequest = z.infer<typeof DropRequestSchema>;

/**
 * Body of POST /game/:gid/units/destroy: scrap stationed units
 */
export const DestroyUnitsRequestSchema = z.object({
    units: unitIds,
});

export type DestroyUnitsRequest = z.infer<typeof DestroyUnitsRequestSchema>;

/** Longest player name (engine/src/rules/lifecycle.ts) */
export const MAX_PLAYER_NAME = 20;

/** The player who made a game: the first to join. Before the start, they may start it early or cancel it, not leave it */
export const CREATOR_ID = 0;

/**
 * Body of POST /game/:gid/join
 */
export const JoinRequestSchema = z.object({
    name: z.string().trim().min(1).max(MAX_PLAYER_NAME),
    race: z.enum(Race),
});

export type JoinRequest = z.infer<typeof JoinRequestSchema>;

/**
 * Body of POST /game/:gid/settle: the start island and the townhall's tile (`StartThere`)
 */
export const SettleRequestSchema = z.object({
    islandId,
    x: coordinate,
    y: coordinate,
});

export type SettleRequest = z.infer<typeof SettleRequestSchema>;

const technologyList = z.array(z.enum(Technology)).max(Object.keys(Technology).length);

/**
 * Body of PUT /game/:gid/research: the whole research queue, first researched first (`SearchOrder`)
 */
export const ResearchOrderRequestSchema = z.object({
    list: technologyList,
});

export type ResearchOrderRequest = z.infer<typeof ResearchOrderRequestSchema>;

/**
 * Body of POST /game/:gid/research/swap: swap two places of the research queue (`SearchSwap`)
 */
export const ResearchSwapRequestSchema = z.object({
    a: z.number().int().min(0),
    b: z.number().int().min(0),
});

export type ResearchSwapRequest = z.infer<typeof ResearchSwapRequestSchema>;

/**
 * Body of POST /game/:gid/technology: switch a researched technology on or off (`EnableTec`)
 */
export const EnableTechnologyRequestSchema = z.object({
    technology: z.enum(Technology),
    enabled: z.boolean(),
});

export type EnableTechnologyRequest = z.infer<typeof EnableTechnologyRequestSchema>;

/**
 * Body of PUT /game/:gid/research/models: the saved research orders (`SaveTecModels`)
 */
export const ResearchModelsRequestSchema = z.object({
    models: z
        .array(z.object({ name: z.string().trim().min(1).max(MAX_PLAYER_NAME), technologies: technologyList }))
        .max(MAX_RESEARCH_MODELS),
});

export type ResearchModelsRequest = z.infer<typeof ResearchModelsRequestSchema>;

/** Longest chat message (archive/client/jeu/src/inter/mod/Chat.hx `maxChars`) */
export const MAX_CHAT_LENGTH = 150;

/**
 * Body of POST /game/:gid/chat (`ChatWrite(msg, canal)`): the channel is a bitmask of the player ids who
 * read the message
 */
export const ChatWriteRequestSchema = z.object({
    text: z.string().trim().min(1).max(MAX_CHAT_LENGTH),
    channel: z.number().int().min(0),
});

export type ChatWriteRequest = z.infer<typeof ChatWriteRequestSchema>;
