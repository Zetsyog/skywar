import { describe, expect, it } from "vitest";
import { BuildingType, ShipType, getBuildingDef, getShipDef } from "@skywar/common";
import { hasBuilding } from "../src/island.ts";
import {
    GameRuleError,
    addShipToIsland,
    buildingBuildTime,
    enqueueBuildingOrder,
    enqueueShipOrder,
    shipBuildTime,
    tick,
} from "../src/rules/index.ts";
import { placeFinished, setupGame } from "./helpers.ts";

describe("production queue", () => {
    it("charges a building once, when it starts, and completes it after its duration", () => {
        const { game, player, island } = setupGame(1000, 1000);
        enqueueBuildingOrder(game, 0, 0, BuildingType.TOWNHALL, 12, 12);

        expect(player.material).toBe(750);
        const duration = island.yard[0]!.duration;
        expect(island.placedBuildings).toHaveLength(1);

        for (let i = 0; i < duration + 1; i++) tick(game);

        expect(island.yard).toHaveLength(0);
        expect(hasBuilding(island, BuildingType.TOWNHALL)).toBe(true);
        expect(player.material).toBeGreaterThanOrEqual(750); // only tick income added since
    });

    it("does not deliver a queued ship that could not be paid for (free production regression)", () => {
        const { game, player, island } = setupGame(1000, 1000);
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
        expect(island.yard[0]!.start).toBe(-1);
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
        expect(island.yard.map((p) => [p.type, p.start])).toEqual([
            [BuildingType.WEAVER, 0],
            [BuildingType.WORKSHOP, -1],
        ]);

        for (let i = 0; i <= island.yard[0]!.duration; i++) tick(game);

        expect(hasBuilding(island, BuildingType.WEAVER)).toBe(true);
        expect(hasBuilding(island, BuildingType.WORKSHOP)).toBe(false);
        expect(island.yard[0]!.type).toBe(BuildingType.WORKSHOP);

        // The next item starts on the following tick
        const startTick = game.currentTime;
        tick(game);
        expect(island.yard[0]!.start).toBe(startTick);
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
        const { game, island } = setupGame(10_000, 10_000);
        placeFinished(island, BuildingType.WORKSHOP, 12, 12);
        island.population = 5;
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        island.placedBuildings = island.placedBuildings.filter((b) => b.type !== BuildingType.WORKSHOP);

        for (let i = 0; i < 100; i++) tick(game);

        expect(island.yard).toHaveLength(1);
        expect(island.yard[0]!.kind).toBe("ship");
        expect(island.yard[0]!.start).toBe(-1);
    });

    it("takes the population cost of a ship when it starts", () => {
        const { game, island } = setupGame();
        placeFinished(island, BuildingType.WORKSHOP, 12, 12);
        island.population = 5;
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        expect(island.population).toBe(5 - getShipDef(ShipType.APICOPTER)!.cost.population);
    });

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

    it("never takes less than one tick", () => {
        const { game, island } = setupGame();
        game.config.TIME_FACTOR = 0.0001;
        expect(buildingBuildTime(game.config, island, getBuildingDef(BuildingType.FIELD)!)).toBe(1);
    });
});
