import { BuildingType, Race, ShipCapacityType, ShipType, Technology } from "../data.ts";
import type { ShipDef } from "./types.ts";

type ShipSpec = Pick<ShipDef, "race" | "type"> & {
    [K in Exclude<keyof ShipDef, "race" | "type">]?: ShipDef[K];
};

function ship(spec: ShipSpec): ShipDef {
    return {
        power: 0,
        speed: 0,
        armor: 0,
        range: 0,
        life: 100,
        baseBuildTime: 100,
        cost: { material: 0, ether: 0, population: 0 },
        buildingRequirements: [],
        technologyRequirements: [],
        capacities: [],
        ...spec,
    };
}

const { RACE0 } = Race;
const B = BuildingType;
const S = ShipType;
const Cap = ShipCapacityType;
const T = Technology;

/**
 * Ship stats, from archive/com/Race0.hx. The order is the display order of the build menu.
 * TODO(phase-7): Race1
 */
const DEFS: readonly ShipDef[] = [
    ship({
        race: RACE0,
        type: S.APICOPTER,
        power: 5,
        life: 20,
        speed: 200,
        range: 300,
        baseBuildTime: 50,
        cost: { material: 30, ether: 0, population: 1 },
        buildingRequirements: [B.WORKSHOP],
    }),
    ship({
        race: RACE0,
        type: S.DRAKKAR,
        power: 15,
        life: 60,
        armor: 1,
        speed: 100,
        range: 400,
        baseBuildTime: 160,
        cost: { material: 90, ether: 0, population: 2 },
        buildingRequirements: [B.WORKSHOP, B.WEAVER],
    }),
    ship({
        race: RACE0,
        type: S.BALLOON,
        life: 25,
        speed: 100,
        range: 300,
        cost: { material: 30, ether: 20, population: 5 },
        buildingRequirements: [B.WEAVER],
        capacities: [{ kind: Cap.COLONIZATION, n: 0 }],
    }),
    ship({
        race: RACE0,
        type: S.BOMBER,
        life: 25,
        speed: 100,
        range: 300,
        cost: { material: 40, ether: 20, population: 1 },
        buildingRequirements: [B.WEAVER],
        technologyRequirements: [T.CANON_POWDER],
        capacities: [{ kind: Cap.BOMB, n: 40 }],
    }),
    ship({
        race: RACE0,
        type: S.HARPIE,
        life: 30,
        armor: 1,
        speed: 200,
        range: 300,
        baseBuildTime: 50,
        cost: { material: 60, ether: 0, population: 1 },
        buildingRequirements: [B.WORKSHOP, B.BARRACKS],
        capacities: [{ kind: Cap.RAID, n: 15 }],
    }),
    ship({
        race: RACE0,
        type: S.MIRE,
        power: 30,
        life: 90,
        speed: 100,
        range: 400,
        baseBuildTime: 130,
        cost: { material: 150, ether: 80, population: 3 },
        buildingRequirements: [B.WEAVER],
    }),
    ship({
        race: RACE0,
        type: S.CONDOR,
        power: 10,
        life: 40,
        armor: 4,
        speed: 300,
        range: 400,
        baseBuildTime: 90,
        cost: { material: 110, ether: 15, population: 1 },
        buildingRequirements: [B.FACTORY, B.BARRACKS],
        capacities: [{ kind: Cap.RAID, n: 20 }],
    }),
    ship({
        race: RACE0,
        type: S.ATLAS,
        power: 10,
        life: 150,
        speed: 100,
        range: 400,
        baseBuildTime: 260,
        cost: { material: 220, ether: 160, population: 3 },
        buildingRequirements: [B.FACTORY, B.WEAVER],
        capacities: [{ kind: Cap.MULTI, n: 10 }],
    }),
    ship({
        race: RACE0,
        type: S.GHOST,
        power: 20,
        life: 20,
        armor: 1,
        speed: 300,
        range: 600,
        baseBuildTime: 70,
        cost: { material: 50, ether: 50, population: 1 },
        buildingRequirements: [B.FACTORY],
        technologyRequirements: [T.ETHERAL_PROPULSION],
        capacities: [
            { kind: Cap.INITIATIVE, n: 0 },
            { kind: Cap.STEALTH, n: 0 },
        ],
    }),
    ship({
        race: RACE0,
        type: S.GAIA,
        power: 35,
        life: 400,
        armor: 4,
        speed: 100,
        range: 400,
        baseBuildTime: 400,
        cost: { material: 500, ether: 200, population: 5 },
        buildingRequirements: [B.FACTORY, B.UNIVERSITY],
        technologyRequirements: [T.CUBIC_FUSION],
        capacities: [{ kind: Cap.MULTI, n: 4 }],
    }),
];

/** Every implemented ship, in build menu order */
export const SHIPS: readonly ShipDef[] = DEFS;

const BY_TYPE: ReadonlyMap<ShipType, ShipDef> = new Map(DEFS.map((def) => [def.type, def]));

/**
 * @returns the stats of a ship, or undefined if it is not implemented yet
 */
export function getShipDef(type: ShipType): ShipDef | undefined {
    return BY_TYPE.get(type);
}
