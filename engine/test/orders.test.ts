import { describe, expect, it } from "vitest";
import {
    BuildingType,
    GameStatus,
    PlayerStatus,
    Race,
    ShipType,
    Technology,
    Tile,
    type TravelOptions,
} from "@skywar/common";
import { createGame } from "../src/game.ts";
import { addUnits, fleetOf } from "../src/island.ts";
import { applyOrder } from "../src/orders.ts";
import { addShipToIsland, GameRuleError } from "../src/rules/index.ts";
import { placeFinished, createTestConfig, setupGame } from "./helpers.ts";

const ONE_WAY: TravelOptions = { oneShot: true, autoColonize: false, priorities: [] };

/** Player 0's game with two Apicopters at home (island 0) and a free island 200 away (island 1) */
function withFleet() {
    const setup = setupGame();
    const { game, island: home } = setup;
    const free = game.islands[1]!;
    home.x = 0;
    home.y = 0;
    free.x = 200;
    free.y = 0;
    addShipToIsland(game, home, ShipType.APICOPTER);
    addShipToIsland(game, home, ShipType.APICOPTER);
    const units = fleetOf(home, 0)!.units.map((u) => u.id);
    return { ...setup, free, units };
}

describe("applyOrder", () => {
    it("joins a player, and gives back their id", () => {
        const game = createGame(0, "orders", createTestConfig());
        expect(applyOrder(game, null, { kind: "join", name: "Ada", race: Race.RACE0 })).toEqual({ playerId: 0 });
        expect(applyOrder(game, null, { kind: "join", name: "Bob", race: Race.RACE0 })).toEqual({ playerId: 1 });
        expect(game.players.map((p) => p.name)).toEqual(["Ada", "Bob"]);
    });

    it("refuses any other order from someone who has not joined", () => {
        const { game } = setupGame();
        expect(() => applyOrder(game, null, { kind: "giveUp" })).toThrow(GameRuleError);
        expect(game.players[0]!.status).toBe(PlayerStatus.ALIVE);
    });

    it("settles a player on a start island", () => {
        const game = createGame(0, "orders", createTestConfig());
        const island = game.islands[0]!;
        island.grid = island.grid.map((col) => col.map(() => Tile.DIRT));
        const { playerId } = applyOrder(game, null, { kind: "join", name: "Ada", race: Race.RACE0 });
        applyOrder(game, playerId, { kind: "settle", islandId: 0, x: 12, y: 12 });
        expect(island.ownerId).toBe(playerId);
        expect(island.placedBuildings.map((b) => b.type)).toEqual([BuildingType.TOWNHALL]);
    });

    it("sets and reorders the research queue", () => {
        const { game, player } = setupGame();
        applyOrder(game, 0, { kind: "setResearch", list: [Technology.GEOLOGY, Technology.ETHERODUC] });
        applyOrder(game, 0, { kind: "swapResearch", a: 0, b: 1 });
        expect(player.research.map((r) => r.technology)).toEqual([Technology.ETHERODUC, Technology.GEOLOGY]);
    });

    it("switches a technology off", () => {
        const { game, player } = setupGame();
        player.technologies.push(Technology.ESCORT);
        applyOrder(game, 0, { kind: "enableTechnology", technology: Technology.ESCORT, enabled: false });
        expect(player.disabledTechnologies).toEqual([Technology.ESCORT]);
    });

    it("writes a chat message at the order's time", () => {
        const { game } = setupGame();
        applyOrder(game, 0, { kind: "writeChat", text: "hello", channel: 1, time: 1234 });
        expect(game.outbox.chat).toMatchObject([{ from: 0, text: "hello", time: 1234 }]);
    });

    it("gives up", () => {
        const { game, player } = setupGame();
        applyOrder(game, 0, { kind: "giveUp" });
        expect(player.status).toBe(PlayerStatus.ABANDON);
    });

    it("refuses the orders of a dead player, but for the chat", () => {
        const { game, island, player } = setupGame();
        placeFinished(island, BuildingType.WEAVER, 12, 12);
        player.status = PlayerStatus.DEAD;
        expect(() => applyOrder(game, 0, { kind: "demolish", islandId: 0, x: 12, y: 12 })).toThrow(/no longer/);
        expect(island.placedBuildings).toHaveLength(1);
        applyOrder(game, 0, { kind: "writeChat", text: "well played", channel: 1, time: 1 });
        expect(game.outbox.chat).toHaveLength(1);
    });

    it("queues a building, then a ship", () => {
        const { game, island } = setupGame();
        placeFinished(island, BuildingType.TOWNHALL, 12, 12);
        placeFinished(island, BuildingType.WORKSHOP, 5, 5);
        island.population = 5;
        applyOrder(game, 0, { kind: "buildBuilding", islandId: 0, type: BuildingType.FIELD, x: 20, y: 20 });
        applyOrder(game, 0, { kind: "buildShip", islandId: 0, type: ShipType.APICOPTER, count: 2 });
        expect(island.yard.map((item) => item.type)).toEqual([
            BuildingType.FIELD,
            ShipType.APICOPTER,
            ShipType.APICOPTER,
        ]);
    });

    it("reorders and cancels yard items", () => {
        const { game, island } = setupGame();
        applyOrder(game, 0, { kind: "buildBuilding", islandId: 0, type: BuildingType.FIELD, x: 20, y: 20 });
        applyOrder(game, 0, { kind: "buildBuilding", islandId: 0, type: BuildingType.QUARRY, x: 5, y: 5 });
        const [field, quarry] = island.yard.map((item) => item.id);
        applyOrder(game, 0, { kind: "swapProduction", islandId: 0, id: quarry!, destId: field! });
        expect(island.yard.map((item) => item.id)).toEqual([quarry, field]);
        applyOrder(game, 0, { kind: "cancelProduction", islandId: 0, id: field! });
        expect(island.yard.map((item) => item.id)).toEqual([quarry]);
    });

    it("demolishes a building", () => {
        const { game, island } = setupGame();
        placeFinished(island, BuildingType.FIELD, 5, 5);
        applyOrder(game, 0, { kind: "demolish", islandId: 0, x: 5, y: 5 });
        expect(island.placedBuildings).toEqual([]);
    });

    it("sends a fleet, changes its orders and calls it back", () => {
        const { game, free, units } = withFleet();
        applyOrder(game, 0, { kind: "sendTravel", islandId: 0, units, destId: free.id, options: ONE_WAY });
        const travel = game.travels[0]!;
        expect(travel.units.map((u) => u.id)).toEqual(units);
        const options = { ...ONE_WAY, oneShot: false };
        applyOrder(game, 0, { kind: "modifyTravel", travelId: travel.id, options });
        expect(travel.options).toEqual(options);
        applyOrder(game, 0, { kind: "cancelTravel", travelId: travel.id });
        expect(travel.isReturning).toBe(true);
    });

    it("lands colonists", () => {
        const { game, free } = withFleet();
        addShipToIsland(game, game.islands[0]!, ShipType.BALLOON);
        const balloon = fleetOf(game.islands[0]!, 0)!.units.pop()!;
        addUnits(free, 0, [balloon]);
        applyOrder(game, 0, { kind: "dropColonists", islandId: free.id, units: [balloon.id] });
        expect(free.ownerId).toBe(0);
    });

    it("scraps units", () => {
        const { game, island, units } = withFleet();
        applyOrder(game, 0, { kind: "destroyUnits", units: [units[0]!] });
        expect(fleetOf(island, 0)!.units.map((u) => u.id)).toEqual([units[1]]);
    });

    it("lets a refusal of the rules through, the game unchanged", () => {
        const { game, island } = setupGame();
        placeFinished(island, BuildingType.FIELD, 5, 5);
        expect(() =>
            applyOrder(game, 0, { kind: "buildBuilding", islandId: 0, type: BuildingType.QUARRY, x: 5, y: 5 }),
        ).toThrow(GameRuleError);
        expect(island.yard).toEqual([]);
        expect(game.status).toBe(GameStatus.PLAY);
    });
});
