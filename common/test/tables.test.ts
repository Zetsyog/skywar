import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
    BUILDINGS,
    BuildingType,
    Race,
    SHIPS,
    ShipType,
    buildingSize,
    getBuildingDef,
    getShipDef,
    isBuildingType,
    isShipType,
    type BuildingDef,
    type ShipDef,
} from "../src/index.ts";
import { ARCHIVE_BUILDINGS, ARCHIVE_SHIPS, type ArchiveBuilding, type ArchiveShip } from "./fixtures/archiveRace0.ts";

const ASSETS = resolve(import.meta.dirname, "../../client/public/assets");

describe.each([
    ["building", BUILDINGS as readonly (BuildingDef | ShipDef)[]],
    ["ship", SHIPS as readonly (BuildingDef | ShipDef)[]],
])("%s table", (_kind, defs) => {
    it("has at most one definition per type", () => {
        const types = defs.map((d) => d.type);
        expect(new Set(types).size).toBe(types.length);
    });

    it("only requires buildings that exist, of the same race", () => {
        for (const def of defs) {
            for (const required of def.buildingRequirements) {
                const requiredDef = getBuildingDef(required);
                expect(requiredDef, `${def.type} requires ${required}`).toBeDefined();
                expect(requiredDef?.race).toBe(def.race);
            }
        }
    });

    it("has positive build times and life, and costs that are not negative", () => {
        for (const def of defs) {
            expect(def.baseBuildTime, def.type).toBeGreaterThan(0);
            expect(def.life, def.type).toBeGreaterThan(0);
            expect(def.cost.material, def.type).toBeGreaterThanOrEqual(0);
            expect(def.cost.ether, def.type).toBeGreaterThanOrEqual(0);
            expect(def.cost.population, def.type).toBeGreaterThanOrEqual(0);
        }
    });
});

describe("building table", () => {
    it("finds every building by its type", () => {
        for (const def of BUILDINGS) {
            expect(getBuildingDef(def.type)).toBe(def);
            expect(buildingSize(def.type)).toBe(def.size);
        }
    });

    it("only has sizes 1 and 2", () => {
        for (const def of BUILDINGS) expect([1, 2], def.type).toContain(def.size);
    });

    it("has no requirement cycle", () => {
        const visit = (type: BuildingType, path: BuildingType[]): void => {
            expect(path, `cycle through ${type}`).not.toContain(type);
            for (const r of getBuildingDef(type)?.buildingRequirements ?? []) visit(r, [...path, type]);
        };
        for (const def of BUILDINGS) visit(def.type, []);
    });

    it("treats unknown buildings as size 1", () => {
        expect(buildingSize(BuildingType.TEMPLE)).toBe(1);
    });
});

describe("ship table", () => {
    it("finds every ship by its type", () => {
        for (const def of SHIPS) expect(getShipDef(def.type)).toBe(def);
    });

    it("needs a building to produce every ship", () => {
        for (const def of SHIPS) expect(def.buildingRequirements.length, def.type).toBeGreaterThan(0);
    });
});

describe("construction type guards", () => {
    it("tells buildings and ships apart", () => {
        expect(isBuildingType("townhall")).toBe(true);
        expect(isBuildingType("apicopter")).toBe(false);
        expect(isShipType("apicopter")).toBe(true);
        expect(isShipType("townhall")).toBe(false);
        expect(isShipType("nothing")).toBe(false);
    });
});

describe("sprites", () => {
    it.each(BUILDINGS.map((d) => d.type))("exist for building %s", (type) => {
        expect(existsSync(`${ASSETS}/building/${type}.png`), "build menu icon").toBe(true);
        expect(existsSync(`${ASSETS}/island/buildings/${type}.png`), "island view").toBe(true);
    });

    it.each(SHIPS.map((d) => d.type))("exist for ship %s", (type) => {
        expect(existsSync(`${ASSETS}/ship/square/${type}.png`), "build menu and fleet panel").toBe(true);
        expect(existsSync(`${ASSETS}/ship/icon/ic_${type}.png`), "map icon").toBe(true);
    });
});

// Archive parity: the tables must hold the original values, except the differences listed in
// docs/ROADMAP.md (Phase 0). Those are expected to fail until they are fixed; fixing one makes its
// `it.fails` fail, as a reminder to remove it from the list.

function archiveBuildingOf(def: BuildingDef): Required<ArchiveBuilding> {
    return {
        category: def.category,
        life: def.life,
        btime: def.baseBuildTime,
        material: def.cost.material,
        ether: def.cost.ether,
        size: def.size,
        power: def.power,
        armor: def.armor,
        isUnique: def.isUnique,
        isUniquePerIsle: def.isUniquePerIsland,
        required: [...def.buildingRequirements].sort(),
        tickMaterial: def.tickResources.material,
        tickEther: def.tickResources.ether,
        food: def.islandModifier.food,
        attack: def.islandModifier.attack,
        defense: def.islandModifier.defense,
    };
}

function withBuildingDefaults(a: ArchiveBuilding): Required<ArchiveBuilding> {
    return {
        ether: 0,
        size: 1,
        power: 0,
        armor: 0,
        isUnique: false,
        isUniquePerIsle: false,
        tickMaterial: 0,
        tickEther: 0,
        food: 0,
        attack: 0,
        defense: 0,
        ...a,
        required: [...(a.required ?? [])].sort(),
    };
}

function archiveShipOf(def: ShipDef): Required<ArchiveShip> {
    return {
        power: def.power,
        life: def.life,
        armor: def.armor,
        speed: def.speed,
        range: def.range,
        population: def.cost.population,
        material: def.cost.material,
        ether: def.cost.ether,
        btime: def.baseBuildTime,
        capacities: def.capacities.map((c) => [c.kind, c.n]),
        required: [...def.buildingRequirements].sort(),
    };
}

function withShipDefaults(a: ArchiveShip): Required<ArchiveShip> {
    return { capacities: [], ...a, required: [...a.required].sort() };
}

/** Fields known to differ from the archive, to fix in ROADMAP Phase 0 */
const BUILDING_DIFFERENCES: [BuildingType, keyof ArchiveBuilding][] = [
    [BuildingType.FIELD, "material"],
    [BuildingType.FACTORY, "category"],
];
const SHIP_DIFFERENCES: [ShipType, keyof ArchiveShip][] = [[ShipType.CONDOR, "speed"]];

const knownDifferences = <T, F>(list: [T, F][], type: T): F[] => list.filter(([t]) => t === type).map(([, f]) => f);

function without<T extends object>(value: T, keys: readonly (keyof T)[]): Partial<T> {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !keys.includes(k as keyof T))) as Partial<T>;
}

describe("archive parity: buildings", () => {
    it("only has Race0 buildings that exist in the archive", () => {
        for (const def of BUILDINGS) {
            expect(def.race).toBe(Race.RACE0);
            expect(ARCHIVE_BUILDINGS[def.type], def.type).toBeDefined();
        }
    });

    it.each(BUILDINGS.map((d) => d.type))("matches the archive for %s", (type) => {
        const known = knownDifferences(BUILDING_DIFFERENCES, type);
        const actual = archiveBuildingOf(getBuildingDef(type)!);
        const expected = withBuildingDefaults(ARCHIVE_BUILDINGS[type]!);
        expect(without(actual, known)).toEqual(without(expected, known));
    });

    it.fails.each(BUILDING_DIFFERENCES)("%s %s still differs from the archive", (type, field) => {
        const actual = archiveBuildingOf(getBuildingDef(type)!);
        expect(actual[field]).toEqual(withBuildingDefaults(ARCHIVE_BUILDINGS[type]!)[field]);
    });

    it.todo("has the Archimortar (ROADMAP Phase 0)");
});

describe("archive parity: ships", () => {
    it("has every Race0 ship of the archive", () => {
        expect(SHIPS.map((d) => d.type).sort()).toEqual(Object.keys(ARCHIVE_SHIPS).sort());
    });

    it.each(SHIPS.map((d) => d.type))("matches the archive for %s", (type) => {
        const known = knownDifferences(SHIP_DIFFERENCES, type);
        const actual = archiveShipOf(getShipDef(type)!);
        const expected = withShipDefaults(ARCHIVE_SHIPS[type]!);
        expect(without(actual, known)).toEqual(without(expected, known));
    });

    it.fails.each(SHIP_DIFFERENCES)("%s %s still differs from the archive", (type, field) => {
        const actual = archiveShipOf(getShipDef(type)!);
        expect(actual[field]).toEqual(withShipDefaults(ARCHIVE_SHIPS[type]!)[field]);
    });
});
