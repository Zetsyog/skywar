import { describe, expect, it } from "vitest";
import {
    BuildingType,
    IslandNewsKind,
    MAX_YARD,
    ShipType,
    Technology,
    getBuildingDef,
    getShipDef,
} from "@skywar/common";
import { hasBuilding } from "../src/island.ts";
import {
    GameRuleError,
    MAX_STARTED_PRODUCTIONS,
    NEVER,
    addShipToIsland,
    buildingBuildTime,
    cancelProduction,
    constructionOrders,
    enqueueBuildingOrder,
    enqueueShipOrder,
    headWaits,
    isPaused,
    maxUnits,
    playerUnits,
    productionDuration,
    shipBuildTime,
    swapProduction,
    tick,
} from "../src/rules/index.ts";
import type { Game } from "../src/state.ts";
import { placeFinished, setupGame } from "./helpers.ts";

/** @returns the id of the item at this place in the yard of island 0 */
function yardId(game: Game, index: number): number {
    const item = game.islands[0]?.yard[index];
    if (!item) throw new Error(`no item ${index.toString()} in the yard`);
    return item.id;
}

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
        const shipsBefore = island.fleets[0]?.units.length ?? 0;

        const apicopter = getShipDef(ShipType.APICOPTER)!;
        // Both could be paid for when they are ordered...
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
        expect(island.fleets[0]!.units.length - shipsBefore).toBe(1);
        expect(island.yard).toHaveLength(1);
        expect(island.yard[0]!.started).toBe(false);
    });

    it("takes an order the player cannot afford, and charges it once when the resources are there", () => {
        const { game, player, island } = setupGame(0, 0);
        const cost = getBuildingDef(BuildingType.WEAVER)!.cost;
        player.material = cost.material - 1;
        player.ether = cost.ether;
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 12, 12);
        for (let i = 0; i < 20; i++) tick(game);
        expect(island.yard[0]).toMatchObject({ started: false, progress: 0 });
        expect(island.placedBuildings).toHaveLength(0);
        expect(player.material).toBe(cost.material - 1);

        player.material = cost.material;
        tick(game);
        expect(island.yard[0]!.started).toBe(true);
        expect(player.material).toBe(0);
        while (island.yard.length > 0) tick(game);
        expect(player.material).toBe(0);
        expect(hasBuilding(island, BuildingType.WEAVER)).toBe(true);
    });

    it("holds the items behind a head that cannot be paid for", () => {
        const { game, player, island } = setupGame(0, 0);
        player.material = getBuildingDef(BuildingType.FIELD)!.cost.material;
        enqueueBuildingOrder(game, 0, 0, BuildingType.TOWNHALL, 12, 12);
        enqueueBuildingOrder(game, 0, 0, BuildingType.FIELD, 20, 20);
        for (let i = 0; i < 20; i++) tick(game);
        expect(island.yard.map((p) => p.started)).toEqual([false, false]);

        // the player may move what they can afford before it
        swapProduction(game, 0, 0, yardId(game, 1), yardId(game, 0));
        expect(island.yard.map((p) => [p.type, p.started])).toEqual([
            [BuildingType.FIELD, true],
            [BuildingType.TOWNHALL, false],
        ]);
    });

    it("counts a required building that is in the yard, and waits if it is cancelled", () => {
        const { game, island } = shipyard();
        island.placedBuildings = island.placedBuildings.filter((b) => b.type !== BuildingType.WORKSHOP);
        expect(() => {
            enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        }).toThrow("Missing required buildings");
        enqueueBuildingOrder(game, 0, 0, BuildingType.FIELD, 14, 14);
        enqueueBuildingOrder(game, 0, 0, BuildingType.WORKSHOP, 10, 10);
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        expect(island.yard).toHaveLength(3);

        cancelProduction(game, 0, 0, yardId(game, 1));
        for (let i = 0; i < 200; i++) tick(game);
        expect(island.yard).toHaveLength(1);
        expect(island.yard[0]!.started).toBe(false);
        expect(headWaits(game, island)).toEqual([{ kind: "building", building: BuildingType.WORKSHOP }]);
    });

    it(`holds at most ${MAX_YARD} items, and refuses whole an order that would go over`, () => {
        const { game, player, island } = shipyard();
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER, MAX_YARD - 2);
        expect(() => {
            enqueueShipOrder(game, 0, 0, ShipType.APICOPTER, 3);
        }).toThrow("The yard is full: at most 100 constructions");
        expect(island.yard).toHaveLength(MAX_YARD - 2);
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        enqueueBuildingOrder(game, 0, 0, BuildingType.FIELD, 10, 10);
        expect(island.yard).toHaveLength(MAX_YARD);
        expect(() => {
            enqueueBuildingOrder(game, 0, 0, BuildingType.FIELD, 14, 14);
        }).toThrow("The yard is full");
        const field = constructionOrders(game, player, island).find((o) => o.type === BuildingType.FIELD);
        expect(field?.lacks).toEqual([{ kind: "yardFull" }]);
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
        island.fleets = [];
        addShipToIsland(game, island, ShipType.APICOPTER);
        expect(island.fleets[0]!.ownerId).toBe(player.id);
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
        expect(island.fleets[0]!.units.map((u) => u.type)).toContain(ShipType.APICOPTER);
        expect(island.population).toBe(5 - getShipDef(ShipType.APICOPTER)!.cost.population);
    });

    it("keeps a finished ship waiting until the island has its population cost", () => {
        const { game, player, island } = setupGame();
        player.technologies.push(Technology.COMMUNICATION); // room for ships, without a townhall's food
        placeFinished(island, BuildingType.WEAVER, 12, 12);
        island.population = 2; // a balloon needs 5
        enqueueShipOrder(game, 0, 0, ShipType.BALLOON);
        const ships = island.fleets[0]?.units.length ?? 0;

        for (let i = 0; i < 200; i++) tick(game);
        expect(island.yard[0]).toMatchObject({ type: ShipType.BALLOON, progress: 1 });
        expect(island.population).toBe(2);
        expect(island.fleets[0]?.units.length ?? 0).toBe(ships);

        island.population = 6;
        tick(game);
        expect(island.yard).toHaveLength(0);
        expect(island.population).toBe(1);
        expect(island.fleets[0]!.units).toHaveLength(ships + 1);
    });

    it("needs more people than a building's population cost to start it", () => {
        const { game, island } = setupGame();
        island.population = 0;
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        expect(island.yard[0]!.started).toBe(false);
        expect(headWaits(game, island)).toEqual([{ kind: "population" }]);
        island.population = 1;
        tick(game);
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
    it("refuses buildings and ships whose technology the player lacks, and lists the technology as a lack", () => {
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
        const lacks = (type: BuildingType | ShipType) =>
            constructionOrders(game, player, island).find((c) => c.type === type)?.lacks;
        expect(lacks(BuildingType.CANON)).toEqual([{ kind: "technology", technology: Technology.CANON_POWDER }]);
        expect(lacks(ShipType.BOMBER)).toEqual([{ kind: "technology", technology: Technology.CANON_POWDER }]);
        expect(lacks(ShipType.BALLOON)).toEqual([]);

        player.technologies.push(Technology.CANON_POWDER);
        expect(lacks(BuildingType.CANON)).toEqual([]);
        expect(lacks(ShipType.BOMBER)).toEqual([]);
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
    // no research completes during the test
    setup.player.research = [];
    return setup;
}

describe("unit limit", () => {
    it("counts the player's ships, at least 1 each, and the ships being built", () => {
        const { game, player, island } = shipyard();
        island.fleets = [];
        addShipToIsland(game, island, ShipType.APICOPTER); // population 1
        addShipToIsland(game, island, ShipType.BALLOON); // population 5
        expect(playerUnits(game, player)).toBe(6);

        enqueueShipOrder(game, 0, 0, ShipType.BALLOON, 2);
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

    it("keeps a ship that would go over the limit waiting for room", () => {
        const { game, island } = shipyard();
        game.config.TIME_FACTOR = 1; // long enough to stay in progress
        island.fleets = [];
        for (let i = 0; i < 16; i++) addShipToIsland(game, island, ShipType.APICOPTER);
        enqueueShipOrder(game, 0, 0, ShipType.BALLOON);
        expect(island.yard[0]!.started).toBe(false);
        expect(headWaits(game, island)).toEqual([{ kind: "unitLimit" }]);
        island.fleets = [];
        tick(game);
        expect(island.yard[0]!.started).toBe(true);
    });

    it("does not start a queued ship until there is room for it", () => {
        const { game, player, island } = shipyard();
        island.fleets = [];
        for (let i = 0; i < 18; i++) addShipToIsland(game, island, ShipType.APICOPTER);
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER, 3);
        expect(island.yard.map((p) => p.started)).toEqual([true, false, false]);
        expect(playerUnits(game, player)).toBe(19);

        for (let i = 0; i < 300; i++) tick(game);
        // 2 built, the last one waits for room
        expect(island.fleets[0]!.units).toHaveLength(20);
        expect(island.yard).toHaveLength(1);
        expect(island.yard[0]!.started).toBe(false);
    });

    it("gives the units of a cancelled ship back", () => {
        const { game, player } = shipyard();
        enqueueShipOrder(game, 0, 0, ShipType.BALLOON);
        const units = playerUnits(game, player);
        cancelProduction(game, 0, 0, yardId(game, 0));
        expect(playerUnits(game, player)).toBe(units - 5);
    });
});

describe("ordering several ships", () => {
    it("queues count ships in one order, paid one at a time", () => {
        const { game, player, island } = shipyard();
        const material = player.material;
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER, 5);
        expect(island.yard).toHaveLength(5);
        expect(island.yard.every((p) => p.type === ShipType.APICOPTER)).toBe(true);
        expect(player.material).toBe(material - getShipDef(ShipType.APICOPTER)!.cost.material);
    });

    it("refuses a count that is not a positive integer", () => {
        const { game } = shipyard();
        expect(() => {
            enqueueShipOrder(game, 0, 0, ShipType.APICOPTER, 0);
        }).toThrow("Invalid number of ships");
        expect(() => {
            enqueueShipOrder(game, 0, 0, ShipType.APICOPTER, 1.5);
        }).toThrow("Invalid number of ships");
    });
});

describe("cancelling a production", () => {
    it("refunds a started item and starts the next one", () => {
        const { game, player, island } = shipyard();
        const apicopter = getShipDef(ShipType.APICOPTER)!;
        const material = player.material;
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER, 2);
        expect(player.material).toBe(material - apicopter.cost.material);

        cancelProduction(game, 0, 0, yardId(game, 0));
        // refunded, then the next one started and paid
        expect(player.material).toBe(material - apicopter.cost.material);
        expect(island.yard).toHaveLength(1);
        expect(island.yard[0]!.started).toBe(true);
    });

    it("refunds nothing for an item that has not started", () => {
        const { game, player, island } = shipyard();
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER, 2);
        const material = player.material;
        cancelProduction(game, 0, 0, yardId(game, 1));
        expect(player.material).toBe(material);
        expect(island.yard).toHaveLength(1);
    });

    it("removes a building under construction from the island", () => {
        const { game, player, island } = shipyard();
        const material = player.material;
        enqueueBuildingOrder(game, 0, 0, BuildingType.FIELD, 10, 10);
        expect(island.placedBuildings.some((b) => b.type === BuildingType.FIELD)).toBe(true);

        cancelProduction(game, 0, 0, yardId(game, 0));
        expect(island.placedBuildings.some((b) => b.type === BuildingType.FIELD)).toBe(false);
        expect(player.material).toBe(material);
        // the tile is free again
        enqueueBuildingOrder(game, 0, 0, BuildingType.FIELD, 10, 10);
    });

    it("cancels the whole stack of queued ships of the same type with group", () => {
        const { game, island } = shipyard();
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER, 3); // the first one starts
        enqueueShipOrder(game, 0, 0, ShipType.BALLOON);
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER, 2);

        cancelProduction(game, 0, 0, yardId(game, 1), true);
        expect(island.yard.map((p) => [p.type, p.started])).toEqual([
            [ShipType.APICOPTER, true],
            [ShipType.BALLOON, false],
            [ShipType.APICOPTER, false],
            [ShipType.APICOPTER, false],
        ]);

        cancelProduction(game, 0, 0, yardId(game, 0), true); // a started item is never part of a stack
        expect(island.yard).toHaveLength(3);
        expect(island.yard[0]).toMatchObject({ type: ShipType.BALLOON, started: true });
    });

    it("refuses an item that is no longer in the yard", () => {
        const { game } = shipyard();
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        const id = yardId(game, 0);
        cancelProduction(game, 0, 0, id);
        expect(() => {
            cancelProduction(game, 0, 0, id);
        }).toThrow("This construction is no longer in the yard");
    });

    it("cancels the item named, even after the items before it finished", () => {
        const { game, island } = shipyard();
        game.config.TIME_FACTOR = 1;
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        enqueueBuildingOrder(game, 0, 0, BuildingType.FIELD, 10, 10);
        enqueueShipOrder(game, 0, 0, ShipType.BALLOON);
        const balloon = yardId(game, 2);
        while (island.yard[0]?.type === ShipType.APICOPTER) tick(game);
        cancelProduction(game, 0, 0, balloon);
        expect(island.yard.map((p) => p.type)).toEqual([BuildingType.FIELD]);
    });
});

describe("reordering the yard", () => {
    it("moves an item, starting the new head and keeping the progress of the old one", () => {
        const { game, island } = shipyard();
        game.config.TIME_FACTOR = 1;
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        enqueueShipOrder(game, 0, 0, ShipType.BALLOON);
        tick(game);
        const progress = island.yard[0]!.progress;
        expect(progress).toBeGreaterThan(0);

        swapProduction(game, 0, 0, yardId(game, 1), yardId(game, 0));
        expect(island.yard.map((p) => [p.type, p.started])).toEqual([
            [ShipType.BALLOON, true],
            [ShipType.APICOPTER, true],
        ]);
        expect(island.yard[1]!.progress).toBe(progress);

        // moving it back does not charge it again
        const material = game.players[0]!.material;
        swapProduction(game, 0, 0, yardId(game, 1), yardId(game, 0));
        expect(game.players[0]!.material).toBe(material);
        expect(island.yard[0]!.progress).toBe(progress);
    });

    it("moves an item to the end of the yard", () => {
        const { game, island } = shipyard();
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        enqueueShipOrder(game, 0, 0, ShipType.BALLOON);
        enqueueBuildingOrder(game, 0, 0, BuildingType.FIELD, 10, 10);
        swapProduction(game, 0, 0, yardId(game, 1), yardId(game, 2));
        expect(island.yard.map((p) => p.type)).toEqual([ShipType.APICOPTER, BuildingType.FIELD, ShipType.BALLOON]);
    });

    it(`refuses to start more than ${MAX_STARTED_PRODUCTIONS} items`, () => {
        const { game, island } = shipyard();
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER, 4);
        swapProduction(game, 0, 0, yardId(game, 1), yardId(game, 0)); // 2 started
        swapProduction(game, 0, 0, yardId(game, 2), yardId(game, 0)); // 3 started
        expect(island.yard.filter((p) => p.started)).toHaveLength(3);

        expect(() => {
            swapProduction(game, 0, 0, yardId(game, 3), yardId(game, 0));
        }).toThrow(/At most 3/);
        // moving the head down is refused too when the item behind it has not started
        swapProduction(game, 0, 0, yardId(game, 3), yardId(game, 1));
        expect(island.yard.map((p) => p.started)).toEqual([true, false, true, true]);
        expect(() => {
            swapProduction(game, 0, 0, yardId(game, 0), yardId(game, 3));
        }).toThrow(/At most 3/);
        // started items can still be reordered
        swapProduction(game, 0, 0, yardId(game, 2), yardId(game, 0));
        expect(island.yard.filter((p) => p.started)).toHaveLength(3);
    });

    it("refuses an item that is not in the yard", () => {
        const { game } = shipyard();
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        expect(() => {
            swapProduction(game, 0, 0, 999, yardId(game, 0));
        }).toThrow("This construction is no longer in the yard");
        expect(() => {
            swapProduction(game, 0, 0, yardId(game, 0), 999);
        }).toThrow("This construction is no longer in the yard");
    });
});

describe("pausing a production", () => {
    it("pauses a started item whose required building is lost, and resumes it when rebuilt", () => {
        const { game, island } = shipyard();
        game.config.TIME_FACTOR = 1;
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        tick(game);
        const production = island.yard[0]!;
        const progress = production.progress;
        const workshop = island.placedBuildings.find((b) => b.type === BuildingType.WORKSHOP)!;

        island.placedBuildings = island.placedBuildings.filter((b) => b !== workshop);
        expect(isPaused(game, island, production)).toBe(true);
        for (let i = 0; i < 10; i++) tick(game);
        expect(production.progress).toBe(progress);

        island.placedBuildings.push(workshop);
        expect(isPaused(game, island, production)).toBe(false);
        tick(game);
        expect(production.progress).toBeGreaterThan(progress);
    });
});

describe("finishing a production", () => {
    it("adds island news and player power", () => {
        const { game, player, island } = shipyard();
        enqueueBuildingOrder(game, 0, 0, BuildingType.FIELD, 10, 10);
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        for (let i = 0; i < 100 && island.yard.length > 0; i++) tick(game);

        expect(island.news.map((n) => n.kind)).toEqual([IslandNewsKind.NEW_BUILDING, IslandNewsKind.NEW_SHIP]);
        expect(island.news[0]).toMatchObject({ building: BuildingType.FIELD });
        expect(island.news[1]).toMatchObject({ ship: ShipType.APICOPTER });
        const field = getBuildingDef(BuildingType.FIELD)!.cost;
        const apicopter = getShipDef(ShipType.APICOPTER)!.cost;
        expect(player.power).toBe(
            Math.round(field.material + 2.5 * field.ether) + Math.round(apicopter.material + 2.5 * apicopter.ether),
        );
    });
});
