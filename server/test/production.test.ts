import { describe, expect, it } from "vitest";
import { BuildingType, ShipType, Technology, getBuildingDef, getShipDef } from "@skywar/common";
import { hasBuilding } from "../src/island.ts";
import {
    GameRuleError,
    NEVER,
    addShipToIsland,
    availableConstructions,
    buildingBuildTime,
    enqueueBuildingOrder,
    enqueueShipOrder,
    maxUnits,
    playerUnits,
    productionDuration,
    shipBuildTime,
    tick,
} from "../src/rules/index.ts";
import { placeFinished, setupGame } from "./helpers.ts";

describe("production queue", () => {
    it("charges a building once, when it starts, and completes it after its duration", () => {
        const { game, player, island } = setupGame(1000, 1000);
        enqueueBuildingOrder(game, 0, 0, BuildingType.TOWNHALL, 12, 12);

        expect(player.material).toBe(750);
        const duration = productionDuration(game, island, island.yard[0]!);
        expect(island.placedBuildings).toHaveLength(1);

        for (let i = 0; i < duration; i++) tick(game);

        expect(island.yard).toHaveLength(0);
        expect(hasBuilding(island, BuildingType.TOWNHALL)).toBe(true);
        expect(player.material).toBeGreaterThanOrEqual(750); // only tick income added since
    });

    it("does not deliver a queued ship that could not be paid for (free production regression)", () => {
        const { game, player, island } = setupGame(1000, 1000);
        player.technologies.push(Technology.COMMUNICATION); // room for ships, without a townhall's income
        placeFinished(island, BuildingType.WORKSHOP, 12, 12);
        island.population = 5;
        tick(game);
        const shipsBefore = island.fleet?.units.length ?? 0;

        const apicopter = getShipDef(ShipType.APICOPTER)!;
        // Two affordable orders are accepted...
        player.material = apicopter.cost.material * 2;
        player.ether = apicopter.cost.ether * 2;
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        // ...then the money is gone before the second one starts
        player.material = 0;
        player.ether = 0;
        game.config.MAX_RESOURCE = 0; // building income can never pay for the second ship

        for (let i = 0; i < 200; i++) tick(game);

        // First ship delivered, second one still waiting and never started
        expect(island.fleet!.units.length - shipsBefore).toBe(1);
        expect(island.yard).toHaveLength(1);
        expect(island.yard[0]!.started).toBe(false);
    });

    it("rejects an order the player cannot afford", () => {
        const { game } = setupGame(0, 0);
        expect(() => {
            enqueueBuildingOrder(game, 0, 0, BuildingType.TOWNHALL, 12, 12);
        }).toThrow(GameRuleError);
    });

    it("reserves the tiles of queued buildings", () => {
        const { game } = setupGame(10_000, 10_000);
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 14, 14);
        // The second weaver is queued but not started: its tile is still reserved
        expect(() => {
            enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 14, 14);
        }).toThrow(/already planned/);
    });

    it("does not allow a second unique building while one is queued", () => {
        const { game } = setupGame(10_000, 10_000);
        enqueueBuildingOrder(game, 0, 0, BuildingType.TOWNHALL, 12, 12);
        expect(() => {
            enqueueBuildingOrder(game, 0, 0, BuildingType.TOWNHALL, 20, 20);
        }).toThrow(/unique/);
    });

    it("gives new ships to the island owner", () => {
        const { game, player, island } = setupGame();
        island.fleet = null;
        addShipToIsland(game, island, ShipType.APICOPTER);
        expect(island.fleet!.ownerId).toBe(player.id);
    });

    it("refuses a ship without its required building", () => {
        const { game, island } = setupGame();
        island.population = 5;
        expect(() => {
            enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        }).toThrow("Missing required buildings");
    });

    it("refuses orders on an island the player does not own", () => {
        const { game } = setupGame();
        expect(() => {
            enqueueBuildingOrder(game, 0, 1, BuildingType.TOWNHALL, 12, 12);
        }).toThrow(/own the island/);
        expect(() => {
            enqueueShipOrder(game, 0, 1, ShipType.APICOPTER);
        }).toThrow(/own the island/);
    });

    it("refuses unknown construction types", () => {
        const { game } = setupGame();
        /* eslint-disable @typescript-eslint/no-unsafe-enum-assignment -- invalid on purpose, as a client could send */
        expect(() => {
            enqueueBuildingOrder(game, 0, 0, "apicopter" as BuildingType, 12, 12);
        }).toThrow(GameRuleError);
        expect(() => {
            enqueueShipOrder(game, 0, 0, "townhall" as ShipType);
        }).toThrow(GameRuleError);
        /* eslint-enable @typescript-eslint/no-unsafe-enum-assignment */
    });

    it("builds the queue in order, one item at a time", () => {
        const { game, island } = setupGame(10_000, 10_000);
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        enqueueBuildingOrder(game, 0, 0, BuildingType.WORKSHOP, 14, 14);
        expect(island.yard.map((p) => [p.type, p.started])).toEqual([
            [BuildingType.WEAVER, true],
            [BuildingType.WORKSHOP, false],
        ]);

        const duration = productionDuration(game, island, island.yard[0]!);
        for (let i = 0; i < duration - 1; i++) tick(game);
        expect(hasBuilding(island, BuildingType.WEAVER)).toBe(false);
        tick(game);

        // The next item starts as soon as the previous one is finished, with no progress yet
        expect(hasBuilding(island, BuildingType.WEAVER)).toBe(true);
        expect(hasBuilding(island, BuildingType.WORKSHOP)).toBe(false);
        expect(island.yard).toHaveLength(1);
        expect(island.yard[0]).toMatchObject({ type: BuildingType.WORKSHOP, started: true, progress: 0 });
    });

    it("raises a building's progress and life steadily until it is finished", () => {
        const { game, island } = setupGame();
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        const building = island.placedBuildings[0]!;
        const progress: number[] = [];
        while (island.yard.length > 0) {
            tick(game);
            progress.push(building.progress);
            expect(building.life).toBe(Math.floor(building.maxLife * building.progress));
        }
        expect(progress).toEqual([...progress].sort((a, b) => a - b));
        expect(progress.at(-1)).toBe(1);
    });

    it("keeps a ship waiting when its required building is lost", () => {
        const { game, player, island } = setupGame(10_000, 10_000);
        player.technologies.push(Technology.COMMUNICATION);
        placeFinished(island, BuildingType.WORKSHOP, 12, 12);
        island.population = 5;
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        island.placedBuildings = island.placedBuildings.filter((b) => b.type !== BuildingType.WORKSHOP);

        for (let i = 0; i < 100; i++) tick(game);

        expect(island.yard).toHaveLength(1);
        expect(island.yard[0]!.kind).toBe("ship");
        expect(island.yard[0]!.started).toBe(false);
    });
});

describe("population costs", () => {
    it("takes the population cost of a ship when it is finished", () => {
        const { game, island } = setupGame();
        placeFinished(island, BuildingType.WORKSHOP, 12, 12);
        placeFinished(island, BuildingType.TOWNHALL, 20, 20); // food for 5
        island.population = 5;
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        expect(island.population).toBe(5);

        const duration = productionDuration(game, island, island.yard[0]!);
        for (let i = 0; i < duration; i++) tick(game);

        expect(island.yard).toHaveLength(0);
        expect(island.fleet!.units.map((u) => u.type)).toContain(ShipType.APICOPTER);
        expect(island.population).toBe(5 - getShipDef(ShipType.APICOPTER)!.cost.population);
    });

    it("keeps a finished ship waiting until the island has its population cost", () => {
        const { game, player, island } = setupGame();
        player.technologies.push(Technology.COMMUNICATION); // room for ships, without a townhall's food
        placeFinished(island, BuildingType.WEAVER, 12, 12);
        island.population = 2; // a balloon needs 5
        enqueueShipOrder(game, 0, 0, ShipType.BALLOON);
        const ships = island.fleet?.units.length ?? 0;

        for (let i = 0; i < 200; i++) tick(game);
        expect(island.yard[0]).toMatchObject({ type: ShipType.BALLOON, progress: 1 });
        expect(island.population).toBe(2);
        expect(island.fleet?.units.length ?? 0).toBe(ships);

        island.population = 6;
        tick(game);
        expect(island.yard).toHaveLength(0);
        expect(island.population).toBe(1);
        expect(island.fleet!.units).toHaveLength(ships + 1);
    });

    it("needs more people than a building's population cost to start it", () => {
        const { game, island } = setupGame();
        island.population = 0;
        expect(() => {
            enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        }).toThrow("Not enough population");
        island.population = 1;
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        expect(island.yard[0]!.started).toBe(true);
    });

    it("pauses the yard while the island has nobody", () => {
        const { game, island } = setupGame();
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        tick(game);
        const progress = island.yard[0]!.progress;
        island.population = 0;
        expect(productionDuration(game, island, island.yard[0]!)).toBe(NEVER);

        for (let i = 0; i < 100; i++) tick(game);
        expect(island.yard[0]!.progress).toBe(progress);

        island.population = 1;
        tick(game);
        expect(island.yard[0]!.progress).toBeGreaterThan(progress);
    });
});

describe("technology requirements", () => {
    it("refuses buildings and ships whose technology the player lacks, and hides them", () => {
        const { game, player, island } = setupGame(10_000, 10_000);
        player.technologies.push(Technology.COMMUNICATION);
        placeFinished(island, BuildingType.WEAVER, 12, 12);
        island.population = 5;
        expect(() => {
            enqueueBuildingOrder(game, 0, 0, BuildingType.CANON, 10, 10);
        }).toThrow("Missing required technologies");
        expect(() => {
            enqueueShipOrder(game, 0, 0, ShipType.BOMBER);
        }).toThrow("Missing required technologies");
        const types = () => availableConstructions(player, island).map((c) => c.type);
        expect(types()).not.toContain(BuildingType.CANON);
        expect(types()).not.toContain(ShipType.BOMBER);
        expect(types()).toContain(ShipType.BALLOON);

        player.technologies.push(Technology.CANON_POWDER);
        expect(types()).toContain(BuildingType.CANON);
        expect(types()).toContain(ShipType.BOMBER);
        enqueueBuildingOrder(game, 0, 0, BuildingType.CANON, 10, 10);
        enqueueShipOrder(game, 0, 0, ShipType.BOMBER);
        expect(island.yard).toHaveLength(2);
    });
});

describe("build times", () => {
    it("builds 30% faster with an Architect", () => {
        const { game, island } = setupGame();
        game.config.TIME_FACTOR = 1;
        const weaver = getBuildingDef(BuildingType.WEAVER)!;
        const apicopter = getShipDef(ShipType.APICOPTER)!;
        expect(buildingBuildTime(game.config, island, weaver)).toBe(150);
        expect(shipBuildTime(game.config, island, apicopter)).toBe(50);

        placeFinished(island, BuildingType.ARCHITECT, 20, 20);
        expect(buildingBuildTime(game.config, island, weaver)).toBe(105);
        expect(shipBuildTime(game.config, island, apicopter)).toBe(40);
    });

    it("builds ships 10% faster per Factory", () => {
        const { game, island } = setupGame();
        game.config.TIME_FACTOR = 1;
        const apicopter = getShipDef(ShipType.APICOPTER)!;
        placeFinished(island, BuildingType.FACTORY, 20, 20);
        expect(shipBuildTime(game.config, island, apicopter)).toBe(45);
        placeFinished(island, BuildingType.FACTORY, 24, 24);
        expect(shipBuildTime(game.config, island, apicopter)).toBe(40); // 50 × 0.81 = 40.5
        expect(buildingBuildTime(game.config, island, getBuildingDef(BuildingType.WEAVER)!)).toBe(150);
    });

    it("scales the duration with the population", () => {
        const { game, island } = setupGame();
        game.config.TIME_FACTOR = 1;
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        const weaver = island.yard[0]!;
        island.population = 2;
        expect(productionDuration(game, island, weaver)).toBe(300);
        island.population = 8;
        expect(productionDuration(game, island, weaver)).toBe(150);
        island.population = 32;
        expect(productionDuration(game, island, weaver)).toBe(75);
    });

    it("never takes less than one tick", () => {
        const { game, island } = setupGame();
        game.config.TIME_FACTOR = 0.0001;
        expect(buildingBuildTime(game.config, island, getBuildingDef(BuildingType.FIELD)!)).toBe(1);
    });
});

/** A game where player 0 can build Apicopters (Workshop) and Balloons (Weaver), with a townhall's unit limit */
function shipyard(material = 10_000, ether = 10_000) {
    const setup = setupGame(material, ether);
    placeFinished(setup.island, BuildingType.TOWNHALL, 30, 30);
    placeFinished(setup.island, BuildingType.WORKSHOP, 26, 26);
    placeFinished(setup.island, BuildingType.WEAVER, 24, 24);
    setup.island.population = 10;
    return setup;
}

describe("unit limit", () => {
    it("counts the player's ships, at least 1 each, and the ships being built", () => {
        const { game, player, island } = shipyard();
        island.fleet = null;
        addShipToIsland(game, island, ShipType.APICOPTER); // population 1
        addShipToIsland(game, island, ShipType.BALLOON); // population 5
        expect(playerUnits(game, player)).toBe(6);

        enqueueShipOrder(game, 0, 0, ShipType.BALLOON);
        enqueueShipOrder(game, 0, 0, ShipType.BALLOON);
        // only the started one counts
        expect(playerUnits(game, player)).toBe(11);
    });

    it("sums the unit limit of finished buildings, adds COMMUNICATION and caps it at MAX_UNITS", () => {
        const { game, player, island } = setupGame();
        expect(maxUnits(game, player)).toBe(0);
        placeFinished(island, BuildingType.TOWNHALL, 30, 30);
        placeFinished(island, BuildingType.BARRACKS, 20, 20);
        expect(maxUnits(game, player)).toBe(22);
        island.placedBuildings[1]!.progress = 0.5;
        expect(maxUnits(game, player)).toBe(20);
        player.technologies.push(Technology.COMMUNICATION);
        expect(maxUnits(game, player)).toBe(50);
        game.config.MAX_UNITS = 40;
        expect(maxUnits(game, player)).toBe(40);
    });

    it("refuses a ship that would go over the limit", () => {
        const { game, island } = shipyard();
        island.fleet = null;
        for (let i = 0; i < 16; i++) addShipToIsland(game, island, ShipType.APICOPTER);
        expect(() => {
            enqueueShipOrder(game, 0, 0, ShipType.BALLOON);
        }).toThrow("You have reached the maximum number of units");
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        expect(island.yard).toHaveLength(1);
    });

    it("does not start a queued ship until there is room for it", () => {
        const { game, player, island } = shipyard();
        island.fleet = null;
        for (let i = 0; i < 18; i++) addShipToIsland(game, island, ShipType.APICOPTER);
        for (let i = 0; i < 3; i++) enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        expect(island.yard.map((p) => p.started)).toEqual([true, false, false]);
        expect(playerUnits(game, player)).toBe(19);

        for (let i = 0; i < 300; i++) tick(game);
        // 2 built, the last one waits for room
        expect(island.fleet!.units).toHaveLength(20);
        expect(island.yard).toHaveLength(1);
        expect(island.yard[0]!.started).toBe(false);
    });
});
