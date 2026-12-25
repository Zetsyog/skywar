import { BuildingCategory, BuildingType, Race, Technology } from "../data.ts";
import type { BuildingDef } from "./types.ts";

type BuildingSpec = Pick<BuildingDef, "race" | "type" | "category"> & {
    [K in Exclude<keyof BuildingDef, "race" | "type" | "category" | "islandModifier">]?: BuildingDef[K];
} & { islandModifier?: Partial<BuildingDef["islandModifier"]> };

function building(spec: BuildingSpec): BuildingDef {
    return {
        isUnique: false,
        isUniquePerIsland: false,
        size: 1,
        power: 0,
        armor: 0,
        life: 100,
        baseBuildTime: 100,
        cost: { material: 0, ether: 0, population: 0 },
        buildingRequirements: [],
        technologyRequirements: [],
        requiresEtherSource: false,
        tickResources: { material: 0, ether: 0 },
        playerModifier: {},
        ...spec,
        islandModifier: { food: 0, attack: 0, defense: 0, view: 0, ...spec.islandModifier },
    };
}

/** View range of an island without a building that raises it (archive/com/BuildingLogic.hx destroyed) */
export const BASE_VIEW = 100;

/**
 * View range of a Watch tower. The archive gives no building a view: 300 is the larger of the two values
 * in the original client's mock data (archive/client/jeu/src/Api.hx).
 */
export const WATCH_TOWER_VIEW = 300;

const { RACE0 } = Race;
const B = BuildingType;
const C = BuildingCategory;
const T = Technology;

/**
 * Building stats, from archive/com/Race0.hx. The order is the display order of the build menu.
 * TODO(phase-7): Race1
 */
const DEFS: readonly BuildingDef[] = [
    building({
        race: RACE0,
        type: B.TOWNHALL,
        category: C.MAIN,
        isUnique: true,
        size: 2,
        life: 300,
        baseBuildTime: 300,
        cost: { material: 250, ether: 0, population: 0 },
        tickResources: { material: 7, ether: 0 },
        islandModifier: { food: 5 },
        playerModifier: { maxUnits: 20 },
    }),
    building({
        race: RACE0,
        type: B.QUARRY,
        category: C.RESOURCE,
        isUniquePerIsland: true,
        size: 2,
        life: 200,
        baseBuildTime: 300,
        cost: { material: 100, ether: 0, population: 0 },
        tickResources: { material: 4, ether: 0 },
    }),
    building({
        race: RACE0,
        type: B.FIELD,
        category: C.FOOD,
        size: 2,
        life: 50,
        baseBuildTime: 40,
        cost: { material: 15, ether: 0, population: 0 },
        islandModifier: { food: 2 },
    }),
    building({
        race: RACE0,
        type: B.WEAVER,
        category: C.CONSTRUCTION,
        baseBuildTime: 150,
        cost: { material: 120, ether: 0, population: 0 },
    }),
    building({
        race: RACE0,
        type: B.WORKSHOP,
        category: C.CONSTRUCTION,
        baseBuildTime: 150,
        cost: { material: 150, ether: 0, population: 0 },
    }),
    building({
        race: RACE0,
        type: B.PUMP,
        category: C.RESOURCE,
        life: 50,
        cost: { material: 60, ether: 0, population: 0 },
        requiresEtherSource: true,
        tickResources: { material: 0, ether: 1 },
    }),
    building({
        race: RACE0,
        type: B.BARRACKS,
        category: C.DEFENSE,
        baseBuildTime: 50,
        cost: { material: 75, ether: 0, population: 0 },
        islandModifier: { attack: 1 },
        playerModifier: { maxUnits: 2 },
    }),
    building({
        race: RACE0,
        type: B.WATCH_TOWER,
        category: C.SPECIAL,
        isUniquePerIsland: true,
        life: 50,
        baseBuildTime: 50,
        cost: { material: 75, ether: 0, population: 0 },
        islandModifier: { view: WATCH_TOWER_VIEW },
    }),
    building({
        race: RACE0,
        type: B.SCHOOL,
        category: C.TECHNO,
        isUniquePerIsland: true,
        cost: { material: 100, ether: 0, population: 0 },
        playerModifier: { uniqueResearchBonus: 0.25 },
    }),
    building({
        race: RACE0,
        type: B.UNIVERSITY,
        category: C.TECHNO,
        isUniquePerIsland: true,
        size: 2,
        life: 200,
        baseBuildTime: 200,
        cost: { material: 200, ether: 80, population: 0 },
        buildingRequirements: [B.SCHOOL, B.WORKSHOP],
        playerModifier: { uniqueResearchBonus: 0.4 },
    }),
    building({
        race: RACE0,
        type: B.LABORATORY,
        category: C.TECHNO,
        life: 50,
        cost: { material: 100, ether: 30, population: 0 },
        buildingRequirements: [B.WORKSHOP, B.UNIVERSITY],
        playerModifier: { researchBonus: 0.1 },
    }),
    building({
        race: RACE0,
        type: B.FARM,
        category: C.FOOD,
        life: 50,
        cost: { material: 150, ether: 0, population: 0 },
        buildingRequirements: [B.WORKSHOP, B.FIELD],
        islandModifier: { food: 3 },
    }),
    building({
        race: RACE0,
        type: B.WINDMILL,
        category: C.FOOD,
        isUniquePerIsland: true,
        cost: { material: 100, ether: 0, population: 0 },
        buildingRequirements: [B.WEAVER],
    }),
    building({
        race: RACE0,
        type: B.CANON,
        category: C.DEFENSE,
        power: 20,
        baseBuildTime: 50,
        cost: { material: 60, ether: 0, population: 0 },
        technologyRequirements: [T.CANON_POWDER],
    }),
    building({
        race: RACE0,
        type: B.FIRE_STATION,
        category: C.SPECIAL,
        cost: { material: 75, ether: 15, population: 0 },
        buildingRequirements: [B.WORKSHOP],
    }),
    building({
        race: RACE0,
        type: B.FACTORY,
        category: C.CONSTRUCTION,
        size: 2,
        life: 200,
        baseBuildTime: 300,
        cost: { material: 450, ether: 200, population: 0 },
        buildingRequirements: [B.WORKSHOP],
    }),
    building({
        race: RACE0,
        type: B.YELLER,
        category: C.DEFENSE,
        power: 35,
        cost: { material: 120, ether: 40, population: 0 },
        buildingRequirements: [B.FACTORY],
    }),
    building({
        race: RACE0,
        type: B.ARCHIMORTAR,
        category: C.SPECIAL,
        size: 2,
        life: 200,
        baseBuildTime: 500,
        cost: { material: 900, ether: 400, population: 0 },
        buildingRequirements: [B.FACTORY],
        technologyRequirements: [T.CANON_POWDER],
        // TODO(phase-3): hits the nearest enemy island every cycle
    }),
    building({
        race: RACE0,
        type: B.BUNKER,
        category: C.DEFENSE,
        armor: 5,
        cost: { material: 100, ether: 0, population: 0 },
        buildingRequirements: [B.FOUNDRY],
        islandModifier: { defense: 3 },
    }),
    building({
        race: RACE0,
        type: B.ARCHITECT,
        category: C.SPECIAL,
        isUniquePerIsland: true,
        cost: { material: 100, ether: 0, population: 0 },
        buildingRequirements: [B.SCHOOL],
    }),
    building({
        race: RACE0,
        type: B.FORT,
        category: C.DEFENSE,
        size: 2,
        power: 60,
        armor: 2,
        life: 300,
        cost: { material: 200, ether: 0, population: 0 },
        technologyRequirements: [T.CANON_POWDER],
        islandModifier: { defense: 4 },
    }),
    building({
        race: RACE0,
        type: B.FOUNDRY,
        category: C.RESOURCE,
        cost: { material: 60, ether: 60, population: 0 },
        buildingRequirements: [B.WORKSHOP, B.QUARRY],
        requiresEtherSource: true,
        tickResources: { material: 2, ether: 0 },
    }),
];

/** Every implemented building, in build menu order */
export const BUILDINGS: readonly BuildingDef[] = DEFS;

const BY_TYPE: ReadonlyMap<BuildingType, BuildingDef> = new Map(DEFS.map((def) => [def.type, def]));

/**
 * @returns the stats of a building, or undefined if it is not implemented yet
 */
export function getBuildingDef(type: BuildingType): BuildingDef | undefined {
    return BY_TYPE.get(type);
}

/**
 * @returns the footprint size of a building (1 when unknown)
 */
export function buildingSize(type: BuildingType): number {
    return BY_TYPE.get(type)?.size ?? 1;
}
