import { describe, expect, it } from "vitest";
import { BuildingType, Race, ShipType } from "@skywar/common";
import { addPlayer } from "../src/game.ts";
import { addShipToIsland, enqueueBuildingOrder } from "../src/rules/index.ts";
import { gameView, islandView } from "../src/views.ts";
import { placeFinished, setupGame } from "./helpers.ts";

/** Player 0 owns island 0 with a building, a queued order, a fleet and people; player 1 owns nothing */
function setup() {
    const { game, player, island } = setupGame(5000, 400);
    placeFinished(island, BuildingType.TOWNHALL, 12, 12);
    enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 20, 20);
    addShipToIsland(game, island, ShipType.APICOPTER);
    island.population = 7;
    const rival = addPlayer(game, "Rival", Race.RACE0);
    rival.material = 11;
    rival.ether = 22;
    return { game, owner: player, rival, island };
}

describe("island view", () => {
    it("shows the owner everything about the island", () => {
        const { game, owner, island } = setup();
        const view = islandView(game, island, owner).attributes;
        expect(view.population).toBe(7);
        expect(view.food).toBe(5);
        expect(view.placedBuildings.map((b) => b.type)).toEqual([BuildingType.TOWNHALL, BuildingType.WEAVER]);
        expect(view.yard).toHaveLength(1);
        expect(view.fleet?.units).toHaveLength(1);
        expect(view.availableConstructions.length).toBeGreaterThan(0);
        expect(view.owner).toEqual({ id: owner.id, name: owner.name, status: owner.status });
    });

    it("shows other players only the position, shape, name and owner", () => {
        const { game, owner, rival, island } = setup();
        const view = islandView(game, island, rival).attributes;
        expect(view).toEqual({
            name: island.name,
            x: island.x,
            y: island.y,
            grid: island.grid,
            owner: { id: owner.id, name: owner.name, status: owner.status },
            population: 0,
            food: 0,
            attack: 0,
            defense: 0,
            availableConstructions: [],
            placedBuildings: [],
            fleet: null,
            events: [],
            yard: [],
        });
    });

    it("gives copies, so changing a view does not change the game", () => {
        const { game, owner, island } = setup();
        const view = islandView(game, island, owner).attributes;
        view.placedBuildings[0]!.life = -1;
        view.fleet!.units[0]!.life = -1;
        expect(island.placedBuildings[0]!.life).not.toBe(-1);
        expect(island.fleet!.units[0]!.life).not.toBe(-1);
    });
});

describe("game view", () => {
    it("shows each player their own resources only", () => {
        const { game, owner, rival } = setup();
        expect(gameView(game, owner).attributes.playerResources).toEqual({ material: owner.material, ether: 400 });
        expect(gameView(game, rival).attributes.playerResources).toEqual({ material: 11, ether: 22 });
    });

    it("never leaks another player's yard, fleet or buildings", () => {
        const { game, owner, rival } = setup();
        const view = gameView(game, rival);
        for (const island of view.attributes.islands) {
            expect(island.attributes.yard).toEqual([]);
            expect(island.attributes.fleet).toBeNull();
            expect(island.attributes.placedBuildings).toEqual([]);
            expect(island.attributes.population).toBe(0);
        }
        const json = JSON.stringify(view);
        expect(json).not.toContain(BuildingType.WEAVER);
        expect(json).not.toContain(ShipType.APICOPTER);
        expect(json).not.toContain(`"material":${owner.material}`);
    });

    it("lists every player and island, and the clock", () => {
        const { game, rival } = setup();
        const view = gameView(game, rival).attributes;
        expect(view.players.map((p) => p.name)).toEqual(["Tester", "Rival"]);
        expect(view.islands).toHaveLength(game.islands.length);
        expect(view.tickDuration).toBe(game.config.TICK_DURATION);
        expect(view.currentTime).toBe(game.currentTime);
    });
});
