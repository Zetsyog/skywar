/**
 * Race0 building and ship stats as defined in the original game, copied by hand from
 * archive/com/Race0.hx (buildings) and archive/com/ShipLogic.hx (ships, `__init`).
 * Values that the original leaves out take its defaults: life 100, btime = life, size 1.
 * `etherSource` is BuildingLogic.requiresEtherSource, `technos` the technosRequired.
 *
 * Only edit this file to fix a copying mistake: it is the reference the tables are compared with.
 */
import {
    BuildingCategory as C,
    BuildingType as B,
    ShipCapacityType as Cap,
    ShipType as S,
    Technology as T,
} from "../../src/index.ts";

export interface ArchiveBuilding {
    category: C;
    life: number;
    btime: number;
    material: number;
    ether?: number;
    size?: number;
    power?: number;
    armor?: number;
    isUnique?: boolean;
    isUniquePerIsle?: boolean;
    required?: B[];
    tickMaterial?: number;
    tickEther?: number;
    food?: number;
    attack?: number;
    defense?: number;
    maxUnits?: number;
    uniqueSearchBonus?: number;
    searchBonus?: number;
    etherSource?: boolean;
    technos?: T[];
}

export const ARCHIVE_BUILDINGS: Partial<Record<B, ArchiveBuilding>> = {
    [B.TOWNHALL]: {
        maxUnits: 20,
        category: C.MAIN,
        isUnique: true,
        life: 300,
        btime: 300,
        material: 250,
        food: 5,
        tickMaterial: 7,
        size: 2,
    },
    [B.QUARRY]: {
        category: C.RESOURCE,
        life: 200,
        btime: 300,
        material: 100,
        tickMaterial: 4,
        isUniquePerIsle: true,
        size: 2,
    },
    [B.FIELD]: { category: C.FOOD, life: 50, btime: 40, material: 15, food: 2, size: 2 },
    [B.WEAVER]: { category: C.CONSTRUCTION, life: 100, btime: 150, material: 120 },
    [B.WORKSHOP]: { category: C.CONSTRUCTION, life: 100, btime: 150, material: 150 },
    [B.PUMP]: { etherSource: true, category: C.RESOURCE, life: 50, btime: 100, material: 60, tickEther: 1 },
    [B.BARRACKS]: { maxUnits: 2, category: C.DEFENSE, life: 100, btime: 50, material: 75, attack: 1 },
    [B.WATCH_TOWER]: { category: C.SPECIAL, isUniquePerIsle: true, life: 50, btime: 50, material: 75 },
    [B.SCHOOL]: {
        uniqueSearchBonus: 0.25,
        category: C.TECHNO,
        life: 100,
        btime: 100,
        isUniquePerIsle: true,
        material: 100,
    },
    [B.UNIVERSITY]: {
        uniqueSearchBonus: 0.4,
        category: C.TECHNO,
        isUniquePerIsle: true,
        life: 200,
        btime: 200,
        material: 200,
        ether: 80,
        size: 2,
        required: [B.WORKSHOP, B.SCHOOL],
    },
    [B.LABORATORY]: {
        searchBonus: 0.1,
        category: C.TECHNO,
        life: 50,
        btime: 100,
        material: 100,
        ether: 30,
        required: [B.WORKSHOP, B.UNIVERSITY],
    },
    [B.FARM]: { category: C.FOOD, life: 50, btime: 100, material: 150, food: 3, required: [B.WORKSHOP, B.FIELD] },
    [B.WINDMILL]: {
        category: C.FOOD,
        isUniquePerIsle: true,
        life: 100,
        btime: 100,
        material: 100,
        required: [B.WEAVER],
    },
    [B.CANON]: { technos: [T.CANON_POWDER], category: C.DEFENSE, life: 100, btime: 50, power: 20, material: 60 },
    [B.FIRE_STATION]: { category: C.SPECIAL, life: 100, btime: 100, material: 75, ether: 15, required: [B.WORKSHOP] },
    [B.FACTORY]: {
        category: C.CONSTRUCTION,
        life: 200,
        btime: 300,
        material: 450,
        ether: 200,
        size: 2,
        required: [B.WORKSHOP],
    },
    [B.YELLER]: {
        category: C.DEFENSE,
        life: 100,
        btime: 100,
        material: 120,
        ether: 40,
        power: 35,
        required: [B.FACTORY],
    },
    [B.ARCHIMORTAR]: {
        technos: [T.CANON_POWDER],
        category: C.SPECIAL,
        life: 200,
        btime: 500,
        material: 900,
        ether: 400,
        size: 2,
        required: [B.FACTORY],
    },
    [B.BUNKER]: {
        category: C.DEFENSE,
        life: 100,
        btime: 100,
        armor: 5,
        defense: 3,
        material: 100,
        required: [B.FOUNDRY],
    },
    [B.ARCHITECT]: {
        category: C.SPECIAL,
        life: 100,
        btime: 100,
        material: 100,
        isUniquePerIsle: true,
        required: [B.SCHOOL],
    },
    [B.FORT]: {
        technos: [T.CANON_POWDER],
        category: C.DEFENSE,
        btime: 100,
        material: 200,
        life: 300,
        armor: 2,
        power: 60,
        defense: 4,
        size: 2,
    },
    [B.FOUNDRY]: {
        etherSource: true,
        category: C.RESOURCE,
        life: 100,
        btime: 100,
        material: 60,
        ether: 60,
        tickMaterial: 2,
        required: [B.WORKSHOP, B.QUARRY],
    },
};

export interface ArchiveShip {
    power: number;
    life: number;
    armor: number;
    speed: number;
    range: number;
    population: number;
    material: number;
    ether: number;
    btime: number;
    capacities?: [Cap, number][];
    required: B[];
    technos?: T[];
}

export const ARCHIVE_SHIPS: Partial<Record<S, ArchiveShip>> = {
    [S.APICOPTER]: {
        ...{ power: 5, life: 20, armor: 0, speed: 200, range: 300 },
        ...{ population: 1, material: 30, ether: 0, btime: 50 },
        required: [B.WORKSHOP],
    },
    [S.DRAKKAR]: {
        ...{ power: 15, life: 60, armor: 1, speed: 100, range: 400 },
        ...{ population: 2, material: 90, ether: 0, btime: 160 },
        required: [B.WORKSHOP, B.WEAVER],
    },
    [S.BALLOON]: {
        ...{ power: 0, life: 25, armor: 0, speed: 100, range: 300 },
        ...{ population: 5, material: 30, ether: 20, btime: 100 },
        capacities: [[Cap.COLONIZATION, 0]],
        required: [B.WEAVER],
    },
    [S.BOMBER]: {
        technos: [T.CANON_POWDER],
        ...{ power: 0, life: 25, armor: 0, speed: 100, range: 300 },
        ...{ population: 1, material: 40, ether: 20, btime: 100 },
        capacities: [[Cap.BOMB, 40]],
        required: [B.WEAVER],
    },
    [S.HARPIE]: {
        ...{ power: 0, life: 30, armor: 1, speed: 200, range: 300 },
        ...{ population: 1, material: 60, ether: 0, btime: 50 },
        capacities: [[Cap.RAID, 15]],
        required: [B.WORKSHOP, B.BARRACKS],
    },
    [S.MIRE]: {
        ...{ power: 30, life: 90, armor: 0, speed: 100, range: 400 },
        ...{ population: 3, material: 150, ether: 80, btime: 130 },
        required: [B.WEAVER],
    },
    [S.CONDOR]: {
        ...{ power: 10, life: 40, armor: 4, speed: 300, range: 400 },
        ...{ population: 1, material: 110, ether: 15, btime: 90 },
        capacities: [[Cap.RAID, 20]],
        required: [B.FACTORY, B.BARRACKS],
    },
    [S.ATLAS]: {
        ...{ power: 10, life: 150, armor: 0, speed: 100, range: 400 },
        ...{ population: 3, material: 220, ether: 160, btime: 260 },
        capacities: [[Cap.MULTI, 10]],
        required: [B.FACTORY, B.WEAVER],
    },
    [S.GHOST]: {
        technos: [T.ETHERAL_PROPULSION],
        ...{ power: 20, life: 20, armor: 1, speed: 300, range: 600 },
        ...{ population: 1, material: 50, ether: 50, btime: 70 },
        capacities: [
            [Cap.INITIATIVE, 0],
            [Cap.STEALTH, 0],
        ],
        required: [B.FACTORY],
    },
    [S.GAIA]: {
        technos: [T.CUBIC_FUSION],
        ...{ power: 35, life: 400, armor: 4, speed: 100, range: 400 },
        ...{ population: 5, material: 500, ether: 200, btime: 400 },
        capacities: [[Cap.MULTI, 4]],
        required: [B.FACTORY, B.UNIVERSITY],
    },
};
