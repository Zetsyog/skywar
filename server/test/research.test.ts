import { describe, expect, it } from "vitest";
import {
    BuildingType,
    GameEventKind,
    getBuildingDef,
    getShipDef,
    IslandNewsKind,
    Race,
    ShipStatus,
    ShipType,
    Technology,
    TECHNOLOGIES,
} from "@skywar/common";
import { addPlayer, newUnitId } from "../src/game.ts";
import { addUnits, fleetOf } from "../src/island.ts";
import {
    buildingBuildTime,
    CONCLAVE_AID_RESOURCES,
    DANGREN_HERITAGE_MATERIAL,
    enableTechnology,
    enqueueShipOrder,
    islandModifiers,
    researchDuration,
    researchRate,
    runCycleEffects,
    saveResearchModels,
    setResearchOrder,
    shipBuildTime,
    swapResearch,
    tick,
    updateResearch,
} from "../src/rules/index.ts";
import type { Game, Player, Unit } from "../src/state.ts";
import { gameView } from "../src/views.ts";
import { placeFinished, setupGame } from "./helpers.ts";

/** Research until the queue's head is done */
function researchHead(game: Game, player: Player) {
    const head = player.research[0];
    if (!head) return;
    const duration = researchDuration(game, player, head.technology);
    for (let i = 0; i < duration; i++) updateResearch(game, player);
}

/** Station a new unit of player 0 at full table life on island 0 */
function stationed(game: Game, type: ShipType): Unit {
    const unit: Unit = { id: newUnitId(game), type, life: getShipDef(type)!.life, status: [] };
    addUnits(game.islands[0]!, 0, [unit]);
    return unit;
}

describe("research rate", () => {
    it("counts a School or University once, and each Laboratory", () => {
        const { game, player, island } = setupGame();
        expect(researchRate(game, player)).toBe(1);
        placeFinished(island, BuildingType.SCHOOL, 10, 10);
        placeFinished(island, BuildingType.SCHOOL, 14, 14);
        placeFinished(island, BuildingType.LABORATORY, 18, 18);
        placeFinished(island, BuildingType.LABORATORY, 22, 22);
        expect(researchRate(game, player)).toBeCloseTo(1 / 1.45);
        player.technologies.push(Technology.ZORETH_STONE);
        expect(researchRate(game, player)).toBeCloseTo(1 / 1.7);
    });

    it("ignores buildings under construction", () => {
        const { game, player, island } = setupGame();
        placeFinished(island, BuildingType.UNIVERSITY, 10, 10);
        island.placedBuildings[0]!.progress = 0.5;
        expect(researchRate(game, player)).toBe(1);
        island.placedBuildings[0]!.progress = 1;
        expect(researchRate(game, player)).toBeCloseTo(1 / 1.4);
    });

    it("shortens the research time", () => {
        const { game, player, island } = setupGame();
        game.config.TIME_FACTOR = 1;
        expect(researchDuration(game, player, Technology.SHIELDS)).toBe(360);
        placeFinished(island, BuildingType.UNIVERSITY, 10, 10);
        expect(researchDuration(game, player, Technology.SHIELDS)).toBe(257);
    });
});

describe("research queue", () => {
    it("starts with every technology of the player's race, in the research screen order", () => {
        const { game } = setupGame();
        const dangren = addPlayer(game, "Dangren", Race.RACE1);
        const expected = TECHNOLOGIES.filter((def) => def.race === Race.RACE1).map((def) => def.type);
        expect(dangren.research.map((r) => r.technology)).toEqual(expected);
        expect(dangren.research.every((r) => r.progress === 0)).toBe(true);
    });

    it("researches the head of the queue, then the next one", () => {
        const { game, player } = setupGame();
        setResearchOrder(game, player.id, [Technology.SHIELDS, Technology.VRILLE]);
        const duration = researchDuration(game, player, Technology.SHIELDS);
        for (let i = 0; i < duration - 1; i++) tick(game);
        expect(player.technologies).toEqual([]);
        tick(game);
        expect(player.technologies).toEqual([Technology.SHIELDS]);
        expect(player.research).toEqual([{ technology: Technology.VRILLE, progress: 0 }]);
        expect(game.events.at(-1)).toMatchObject({
            kind: GameEventKind.SEARCH_DONE,
            playerId: player.id,
            technology: Technology.SHIELDS,
        });
    });

    it("keeps the progress of the technologies that stay in the queue", () => {
        const { game, player } = setupGame();
        setResearchOrder(game, player.id, [Technology.SHIELDS, Technology.VRILLE]);
        updateResearch(game, player);
        const progress = player.research[0]!.progress;
        setResearchOrder(game, player.id, [Technology.VRILLE, Technology.SHIELDS]);
        expect(player.research).toEqual([
            { technology: Technology.VRILLE, progress: 0 },
            { technology: Technology.SHIELDS, progress },
        ]);
    });

    it("refuses another race's, a known or a repeated technology", () => {
        const { game, player } = setupGame();
        player.technologies.push(Technology.SHIELDS);
        expect(() => {
            setResearchOrder(game, player.id, [Technology.DANGREN_HERITAGE]);
        }).toThrow(/race/);
        expect(() => {
            setResearchOrder(game, player.id, [Technology.SHIELDS]);
        }).toThrow(/already/);
        expect(() => {
            setResearchOrder(game, player.id, [Technology.VRILLE, Technology.VRILLE]);
        }).toThrow(/twice/);
    });

    it("swaps two places of the queue", () => {
        const { game, player } = setupGame();
        setResearchOrder(game, player.id, [Technology.SHIELDS, Technology.VRILLE, Technology.ESCORT]);
        swapResearch(game, player.id, 0, 2);
        expect(player.research.map((r) => r.technology)).toEqual([
            Technology.ESCORT,
            Technology.VRILLE,
            Technology.SHIELDS,
        ]);
        expect(() => {
            swapResearch(game, player.id, 0, 3);
        }).toThrow(/no research/);
    });

    it("shows the queue with counters", () => {
        const { game, player } = setupGame();
        setResearchOrder(game, player.id, [Technology.SHIELDS, Technology.VRILLE]);
        const { research, researchRate: rate } = gameView(game, player).attributes.playerResources;
        expect(rate).toBe(1);
        expect(research).toEqual([
            { technology: Technology.SHIELDS, progress: 0, counter: { start: 0, end: 4 } },
            { technology: Technology.VRILLE, progress: 0, counter: { start: -1, end: 3 } },
        ]);
    });
});

describe("technology switches and saved orders", () => {
    it("switches ESCORT off and on, and only a known ESCORT", () => {
        const { game, player } = setupGame();
        expect(() => {
            enableTechnology(game, player.id, Technology.ESCORT, false);
        }).toThrow(/not researched/);
        player.technologies.push(Technology.ESCORT, Technology.SHIELDS);
        expect(() => {
            enableTechnology(game, player.id, Technology.SHIELDS, false);
        }).toThrow(/cannot be switched off/);
        enableTechnology(game, player.id, Technology.ESCORT, false);
        enableTechnology(game, player.id, Technology.ESCORT, false);
        expect(player.disabledTechnologies).toEqual([Technology.ESCORT]);
        enableTechnology(game, player.id, Technology.ESCORT, true);
        expect(player.disabledTechnologies).toEqual([]);
    });

    it("saves research orders, even with known technologies", () => {
        const { game, player } = setupGame();
        player.technologies.push(Technology.SHIELDS);
        saveResearchModels(game, player.id, [{ name: " Attack ", technologies: [Technology.SHIELDS] }]);
        expect(player.researchModels).toEqual([{ name: "Attack", technologies: [Technology.SHIELDS] }]);
    });

    it("refuses too many orders, a bad name or another race's technology", () => {
        const { game, player } = setupGame();
        const model = { name: "A", technologies: [] };
        expect(() => {
            saveResearchModels(
                game,
                player.id,
                Array.from({ length: 13 }, () => model),
            );
        }).toThrow(/At most 12/);
        expect(() => {
            saveResearchModels(game, player.id, [{ name: " ", technologies: [] }]);
        }).toThrow(/characters/);
        expect(() => {
            saveResearchModels(game, player.id, [{ name: "A", technologies: [Technology.STEROID_OAT] }]);
        }).toThrow(/race/);
    });
});

describe("once-only effects", () => {
    it("SHIELDS and VARNISH strengthen the units that exist", () => {
        const { game, player } = setupGame();
        const drakkar = stationed(game, ShipType.DRAKKAR);
        const apicopter = stationed(game, ShipType.APICOPTER);
        apicopter.status.push(ShipStatus.PARASITE, ShipStatus.POISON);
        setResearchOrder(game, player.id, [Technology.SHIELDS, Technology.VARNISH]);
        researchHead(game, player);
        expect([drakkar.life, apicopter.life]).toEqual([90, 20]);
        researchHead(game, player);
        expect([drakkar.life, apicopter.life]).toEqual([100, 30]);
        expect(apicopter.status).toEqual([ShipStatus.POISON]);
    });

    it("gives the Dangren resources with DANGREN_HERITAGE and CONCLAVE_AID", () => {
        const { game } = setupGame();
        const dangren = addPlayer(game, "Dangren", Race.RACE1);
        setResearchOrder(game, dangren.id, [
            Technology.DANGREN_HERITAGE,
            Technology.CONCLAVE_AID,
            Technology.MARTIAL_ART,
        ]);
        const { material, ether } = dangren;
        researchHead(game, dangren);
        expect(dangren.material).toBe(material + DANGREN_HERITAGE_MATERIAL);
        researchHead(game, dangren);
        expect(dangren.ether).toBe(ether);
        researchHead(game, dangren);
        expect(dangren.material).toBe(material + DANGREN_HERITAGE_MATERIAL + CONCLAVE_AID_RESOURCES);
        expect(dangren.ether).toBe(ether + CONCLAVE_AID_RESOURCES);
    });

    // TODO(phase-7): test on summoned units, Hoplites and Goliaths once the Dangren ships are in the table
    it("STEROID_OAT leaves other units alone and POROUS_MARBLE caps life at the maximum", () => {
        const { game } = setupGame();
        const dangren = addPlayer(game, "Dangren", Race.RACE1);
        const unit: Unit = { id: newUnitId(game), type: ShipType.APICOPTER, life: 25, status: [] };
        addUnits(game.islands[1]!, dangren.id, [unit]);
        setResearchOrder(game, dangren.id, [Technology.STEROID_OAT, Technology.POROUS_MARBLE]);
        researchHead(game, dangren);
        expect(unit.life).toBe(25);
        researchHead(game, dangren);
        expect(unit.life).toBe(20);
    });
});

describe("lasting effects", () => {
    it("FERTILIZER and TRACTOR add food per Field, BREEDING per island", () => {
        const { player, island } = setupGame();
        placeFinished(island, BuildingType.FIELD, 10, 10);
        placeFinished(island, BuildingType.FIELD, 14, 14);
        const food = islandModifiers(island).food;
        player.technologies.push(Technology.FERTILIZER, Technology.TRACTOR);
        expect(islandModifiers(island, player.technologies).food).toBe(food + 12);
        expect(islandModifiers(island, [Technology.BREEDING]).food).toBe(food + 3);
    });

    it("VRILLE, MARTIAL_LAW and SEWING_MACHINE change build times", () => {
        const { game, island } = setupGame();
        game.config.TIME_FACTOR = 1;
        const quarry = getBuildingDef(BuildingType.QUARRY)!;
        const weaver = getBuildingDef(BuildingType.WEAVER)!;
        const time = buildingBuildTime(game.config, island, quarry);
        expect(buildingBuildTime(game.config, island, quarry, [Technology.VRILLE])).toBe(Math.floor(time * 0.5));
        expect(buildingBuildTime(game.config, island, weaver, [Technology.MARTIAL_LAW])).toBe(Math.floor(150 * 1.25));
        const balloon = getShipDef(ShipType.BALLOON)!;
        const apicopter = getShipDef(ShipType.APICOPTER)!;
        const balloonTime = shipBuildTime(game.config, island, balloon);
        expect(shipBuildTime(game.config, island, balloon, [Technology.SEWING_MACHINE])).toBe(
            Math.floor(balloonTime * 0.7),
        );
        expect(shipBuildTime(game.config, island, apicopter, [Technology.SEWING_MACHINE])).toBe(50);
    });

    it("ROYAL_CHIMNEY turns 1 ether into 3 material each cycle", () => {
        const { game, player, island } = setupGame(100, 1);
        placeFinished(island, BuildingType.TOWNHALL, 10, 10);
        runCycleEffects(game, player, island);
        expect([player.material, player.ether]).toEqual([100, 1]);
        player.technologies.push(Technology.ROYAL_CHIMNEY);
        runCycleEffects(game, player, island);
        runCycleEffects(game, player, island);
        expect([player.material, player.ether]).toEqual([103, 0]);
    });

    it("STERILIZING_BATH cures one unit per Fountain each cycle, Parasite first", () => {
        const { game, player, island } = setupGame();
        placeFinished(island, BuildingType.FOUNTAIN, 10, 10);
        const healthy = stationed(game, ShipType.APICOPTER);
        const sick = stationed(game, ShipType.APICOPTER);
        const other = stationed(game, ShipType.APICOPTER);
        sick.status.push(ShipStatus.POISON, ShipStatus.PARASITE);
        other.status.push(ShipStatus.POISON);
        runCycleEffects(game, player, island);
        expect(sick.status).toHaveLength(2);
        player.technologies.push(Technology.STERILIZING_BATH);
        runCycleEffects(game, player, island);
        expect([healthy.status, sick.status, other.status]).toEqual([[], [ShipStatus.POISON], [ShipStatus.POISON]]);
        runCycleEffects(game, player, island);
        runCycleEffects(game, player, island);
        expect([sick.status, other.status]).toEqual([[], []]);
    });
});

describe("ESCORT", () => {
    function shipyard() {
        const setup = setupGame(10_000, 10_000);
        placeFinished(setup.island, BuildingType.TOWNHALL, 30, 30);
        placeFinished(setup.island, BuildingType.WORKSHOP, 26, 26);
        placeFinished(setup.island, BuildingType.WEAVER, 24, 24);
        setup.island.population = 10;
        setup.island.fleets = [];
        return setup;
    }

    function build(game: Game, type: ShipType) {
        enqueueShipOrder(game, 0, 0, type);
        for (let i = 0; i < 200 && game.islands[0]!.yard.length > 0; i++) tick(game);
    }

    it("adds an Apicopter to each other ship, for one inhabitant", () => {
        const { game, player, island } = shipyard();
        player.technologies.push(Technology.ESCORT);
        island.population = 20;
        build(game, ShipType.DRAKKAR);
        expect(fleetOf(island, 0)?.units.map((u) => u.type)).toEqual([ShipType.DRAKKAR, ShipType.APICOPTER]);
        expect(island.news.filter((n) => n.kind === IslandNewsKind.NEW_SHIP)).toHaveLength(2);
        build(game, ShipType.APICOPTER);
        expect(fleetOf(island, 0)?.units).toHaveLength(3);
    });

    it("adds nothing while switched off", () => {
        const { game, player, island } = shipyard();
        player.technologies.push(Technology.ESCORT);
        player.disabledTechnologies.push(Technology.ESCORT);
        build(game, ShipType.DRAKKAR);
        expect(fleetOf(island, 0)?.units.map((u) => u.type)).toEqual([ShipType.DRAKKAR]);
    });
});
