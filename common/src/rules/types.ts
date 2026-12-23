import type { BuildingCategory, BuildingType, Cost, Race, ShipCapacity, ShipType, Technology } from "../data.ts";

/** Resources produced every cycle */
export interface Income {
    material: number;
    ether: number;
}

/** Island stats granted by a finished building */
export interface IslandModifier {
    food: number;
    attack: number;
    defense: number;
    view: number;
}

/** Player stats granted by a finished building (not applied yet) */
export interface PlayerModifier {
    uniqueResearchBonus?: number;
    researchBonus?: number;
    /** Raises the player's unit limit */
    maxUnits?: number;
}

export interface BuildingDef {
    readonly race: Race;
    readonly type: BuildingType;
    readonly category: BuildingCategory;
    /** One per player */
    readonly isUnique: boolean;
    /** One per island */
    readonly isUniquePerIsland: boolean;
    /** 1 or 2 (a 2×2 footprint, see buildingFootprint) */
    readonly size: number;
    readonly power: number;
    readonly armor: number;
    readonly life: number;
    /** Build time in time units, before TIME_FACTOR and bonuses */
    readonly baseBuildTime: number;
    readonly cost: Readonly<Cost>;
    readonly buildingRequirements: readonly BuildingType[];
    /** Technologies the player must have researched */
    readonly technologyRequirements: readonly Technology[];
    /** Must stand on an ether geyser */
    readonly requiresEtherSource: boolean;
    readonly tickResources: Readonly<Income>;
    readonly islandModifier: Readonly<IslandModifier>;
    readonly playerModifier: Readonly<PlayerModifier>;
}

export interface ShipDef {
    readonly race: Race;
    readonly type: ShipType;
    readonly power: number;
    readonly speed: number;
    readonly armor: number;
    readonly range: number;
    readonly life: number;
    /** Build time in time units, before TIME_FACTOR and bonuses */
    readonly baseBuildTime: number;
    readonly cost: Readonly<Cost>;
    readonly buildingRequirements: readonly BuildingType[];
    /** Technologies the player must have researched */
    readonly technologyRequirements: readonly Technology[];
    readonly capacities: readonly Readonly<ShipCapacity>[];
}
