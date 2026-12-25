import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
    BUILDINGS,
    BuildingType,
    Race,
    SHIPS,
    TECHNOLOGIES,
    TECHNOLOGY_TEXTS,
    Technology,
    TechnologyPrice,
    canBeDisabled,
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

    it("only requires known technologies", () => {
        for (const def of defs) {
            for (const tech of def.technologyRequirements) {
                expect(Object.values(Technology), `${def.type} requires ${tech}`).toContain(tech);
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
        expect(existsSync(`${ASSETS}/building/${type}.png`), "fight replay").toBe(true);
        expect(existsSync(`${ASSETS}/island/buildings/${type}.png`), "island view, build menu and yard").toBe(true);
    });

    it.each(SHIPS.map((d) => d.type))("exist for ship %s", (type) => {
        expect(existsSync(`${ASSETS}/ship/square/${type}.png`), "build menu and fleet panel").toBe(true);
        expect(existsSync(`${ASSETS}/ship/icon/ic_${type}.png`), "map icon").toBe(true);
    });
});

// Archive parity: the tables must hold the original values.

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
        maxUnits: def.playerModifier.maxUnits ?? 0,
        uniqueSearchBonus: def.playerModifier.uniqueResearchBonus ?? 0,
        searchBonus: def.playerModifier.researchBonus ?? 0,
        etherSource: def.requiresEtherSource,
        technos: [...def.technologyRequirements].sort(),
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
        maxUnits: 0,
        uniqueSearchBonus: 0,
        searchBonus: 0,
        etherSource: false,
        ...a,
        required: [...(a.required ?? [])].sort(),
        technos: [...(a.technos ?? [])].sort(),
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
        technos: [...def.technologyRequirements].sort(),
    };
}

function withShipDefaults(a: ArchiveShip): Required<ArchiveShip> {
    return { capacities: [], ...a, required: [...a.required].sort(), technos: [...(a.technos ?? [])].sort() };
}

describe("archive parity: buildings", () => {
    it("only has Race0 buildings that exist in the archive", () => {
        for (const def of BUILDINGS) {
            expect(def.race).toBe(Race.RACE0);
            expect(ARCHIVE_BUILDINGS[def.type], def.type).toBeDefined();
        }
    });

    it("has every Race0 building of the archive", () => {
        expect(BUILDINGS.map((d) => d.type).sort()).toEqual(Object.keys(ARCHIVE_BUILDINGS).sort());
    });

    it.each(BUILDINGS.map((d) => d.type))("matches the archive for %s", (type) => {
        expect(archiveBuildingOf(getBuildingDef(type)!)).toEqual(withBuildingDefaults(ARCHIVE_BUILDINGS[type]!));
    });
});

describe("archive parity: ships", () => {
    it("has every Race0 ship of the archive", () => {
        expect(SHIPS.map((d) => d.type).sort()).toEqual(Object.keys(ARCHIVE_SHIPS).sort());
    });

    it.each(SHIPS.map((d) => d.type))("matches the archive for %s", (type) => {
        expect(archiveShipOf(getShipDef(type)!)).toEqual(withShipDefaults(ARCHIVE_SHIPS[type]!));
    });
});

describe("technology table", () => {
    const gamePlay = resolve(import.meta.dirname, "../../archive/com/GamePlay.hx");

    it("has one entry per technology", () => {
        expect(TECHNOLOGIES.map((t) => t.type).sort()).toEqual(Object.values(Technology).sort());
    });

    it("has a name, a description and a story for each technology", () => {
        for (const type of Object.values(Technology)) {
            const text = TECHNOLOGY_TEXTS[type];
            expect(text.name.length * text.description.length * text.story.length).toBeGreaterThan(0);
        }
    });

    it("only lets ESCORT be switched off", () => {
        expect(Object.values(Technology).filter(canBeDisabled)).toEqual([Technology.ESCORT]);
    });

    it.runIf(existsSync(gamePlay))("matches GamePlay.getTechno", () => {
        const source = readFileSync(gamePlay, "utf8");
        const tiers: Record<string, TechnologyPrice> = {
            FREE: TechnologyPrice.FREE,
            TP_1: TechnologyPrice.TIER_1,
            TP_2: TechnologyPrice.TIER_2,
            TP_3: TechnologyPrice.TIER_3,
            TP_4: TechnologyPrice.TIER_4,
        };
        const entries = [...source.matchAll(/case (\w+):\s*\{ race:(\d), time:\s*(\d+),\s*price:(\w+) \}/g)];
        expect(entries).toHaveLength(Object.values(Technology).length);
        for (const [, name, race, time, price] of entries) {
            const def = TECHNOLOGIES.find((d) => d.type.toUpperCase() === name);
            expect(def, name).toEqual({
                type: name!.toLowerCase(),
                race: race === "0" ? Race.RACE0 : Race.RACE1,
                time: Number(time),
                price: tiers[price!],
            });
        }
    });
});
