import { BuildingType, ShipType } from "@skywar/common";
import { describe, expect, it } from "vitest";
import { GameRuleError } from "../src/Network.ts";
import { createGame, placeFinished } from "./helpers.ts";

describe("production queue", () => {
    it("charges a building once, when it starts, and completes it after its duration", () => {
        const { logic, game, player, island } = createGame(1000, 1000);
        logic.enqueueBuildingConstructionOrder(game, 0, 0, BuildingType.TOWNHALL, 12, 12);

        expect(player.material).toBe(750);
        const duration = island.yard[0]!.duration;
        expect(island.placedBuildings).toHaveLength(1);

        for (let i = 0; i < duration + 1; i++) logic.update(game);

        expect(island.yard).toHaveLength(0);
        expect(island.hasBuilding(BuildingType.TOWNHALL)).toBe(true);
        expect(player.material).toBeGreaterThanOrEqual(750); // only tick income added since
    });

    it("does not deliver a queued ship that could not be paid for (free production regression)", () => {
        const { logic, game, player, island } = createGame(1000, 1000);
        placeFinished(island, BuildingType.WORKSHOP, 12, 12);
        island.population = 5;
        logic.update(game);
        const shipsBefore = island.fleet?.units.length ?? 0;

        const apicopter = logic.getShip(ShipType.APICOPTER)!;
        // Two affordable orders are accepted...
        player.material = apicopter.cost.material * 2;
        player.ether = apicopter.cost.ether * 2;
        logic.enqueueShipConstructionOrder(game, 0, 0, ShipType.APICOPTER);
        logic.enqueueShipConstructionOrder(game, 0, 0, ShipType.APICOPTER);
        // ...then the money is gone before the second one starts
        player.material = 0;
        player.ether = 0;
        logic.config.MAX_RESOURCE = 0; // building income can never pay for the second ship

        for (let i = 0; i < 200; i++) logic.update(game);

        // First ship delivered, second one still waiting and never started
        expect(island.fleet!.units.length - shipsBefore).toBe(1);
        expect(island.yard).toHaveLength(1);
        expect(island.yard[0]!.start).toBe(-1);
    });

    it("rejects an order the player cannot afford", () => {
        const { logic, game } = createGame(0, 0);
        expect(() => logic.enqueueBuildingConstructionOrder(game, 0, 0, BuildingType.TOWNHALL, 12, 12)).toThrow(
            GameRuleError,
        );
    });

    it("reserves the tiles of queued buildings", () => {
        const { logic, game } = createGame(10_000, 10_000);
        logic.enqueueBuildingConstructionOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        logic.enqueueBuildingConstructionOrder(game, 0, 0, BuildingType.WEAVER, 14, 14);
        // The second weaver is queued but not started: its tile is still reserved
        expect(() => logic.enqueueBuildingConstructionOrder(game, 0, 0, BuildingType.WEAVER, 14, 14)).toThrow(
            /already planned/,
        );
    });

    it("does not allow a second unique building while one is queued", () => {
        const { logic, game } = createGame(10_000, 10_000);
        logic.enqueueBuildingConstructionOrder(game, 0, 0, BuildingType.TOWNHALL, 12, 12);
        expect(() => logic.enqueueBuildingConstructionOrder(game, 0, 0, BuildingType.TOWNHALL, 20, 20)).toThrow(
            /unique/,
        );
    });

    it("gives new ships to the island owner", () => {
        const { logic, game, player, island } = createGame();
        island.fleet = null;
        logic.addShipToIsland(game, island, ShipType.APICOPTER);
        expect(island.fleet!.owner_id).toBe(player.id);
    });
});
