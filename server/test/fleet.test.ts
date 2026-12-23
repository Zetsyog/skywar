import { describe, expect, it } from "vitest";
import { IslandNewsKind, Race, ShipType, Technology, type TravelOptions } from "@skywar/common";
import { addPlayer, attachIslandToPlayer } from "../src/game.ts";
import { addUnits, fleetOf } from "../src/island.ts";
import { addShipToIsland, destroyUnits, dropColonists, startTravel, tick } from "../src/rules/index.ts";
import type { Game, Island } from "../src/state.ts";
import { setupGame } from "./helpers.ts";

/**
 * Player 0 owns island 0 with an Apicopter and a Balloon, and has the same two units on
 * the free island 1, 200 away.
 */
function setup() {
    const { game, player, island: home } = setupGame();
    const free = game.islands[1]!;
    home.x = 0;
    home.y = 0;
    free.x = 200;
    free.y = 0;
    for (let i = 0; i < 2; i++) {
        addShipToIsland(game, home, ShipType.APICOPTER);
        addShipToIsland(game, home, ShipType.BALLOON);
    }
    // the second pair goes to the free island
    addUnits(free, player.id, fleetOf(home, player.id)!.units.splice(2, 2));
    const [apicopter, balloon] = fleetOf(free, player.id)!.units.map((u) => u.id);
    return { game, player, home, free, apicopter: apicopter!, balloon: balloon! };
}

const unitIds = (island: Island, ownerId = 0) => fleetOf(island, ownerId)?.units.map((u) => u.id) ?? [];

function playUntil(game: Game, last: number) {
    while (game.currentTime <= last) tick(game);
}

describe("landing colonists", () => {
    it("gives the free island to the player, with the colonist's population", () => {
        const { game, player, free, apicopter, balloon } = setup();
        game.currentTime = 7;
        dropColonists(game, player.id, free.id, [apicopter, balloon]);
        expect(free.ownerId).toBe(player.id);
        expect(free.population).toBe(5); // a Balloon's population cost
        expect(free.lastPopulationGainTick).toBe(7);
        expect(free.news).toEqual([{ tick: 7, kind: IslandNewsKind.COLONIZE, playerId: player.id }]);
        // the Apicopter cannot colonise: it stays
        expect(unitIds(free)).toEqual([apicopter]);
    });

    it("lands every selected colonist", () => {
        const { game, player, free, balloon } = setup();
        addShipToIsland(game, game.islands[0]!, ShipType.BALLOON);
        const second = fleetOf(game.islands[0]!, player.id)!.units.pop()!;
        addUnits(free, player.id, [second]);
        dropColonists(game, player.id, free.id, [balloon, second.id]);
        expect(free.population).toBe(10);
        expect(unitIds(free)).toHaveLength(1);
    });

    it("lets Apicopters land with PARACHUTE", () => {
        const { game, player, free, apicopter } = setup();
        expect(() => {
            dropColonists(game, player.id, free.id, [apicopter]);
        }).toThrow("None of the selected units can colonise");
        player.technologies.push(Technology.PARACHUTE);
        dropColonists(game, player.id, free.id, [apicopter]);
        expect(free.population).toBe(1);
    });

    it("refuses an island that has an owner", () => {
        const { game, player, home } = setup();
        const balloon = fleetOf(home, player.id)!.units.find((u) => u.type === ShipType.BALLOON)!;
        expect(() => {
            dropColonists(game, player.id, home.id, [balloon.id]);
        }).toThrow("This island already has an owner");
    });

    it("refuses an island where another player's units stand", () => {
        const { game, player, free, balloon } = setup();
        const rival = addPlayer(game, "Rival", Race.RACE0);
        addUnits(free, rival.id, [{ id: 900, type: ShipType.APICOPTER, life: 20, status: [] }]);
        expect(() => {
            dropColonists(game, player.id, free.id, [balloon]);
        }).toThrow("Another player's units hold this island");
        expect(free.ownerId).toBeNull();
    });

    it("refuses units that are not there", () => {
        const { game, player, free } = setup();
        expect(() => {
            dropColonists(game, player.id, free.id, [4242]);
        }).toThrow("Unit 4242 is not one of your units on this island");
        expect(() => {
            dropColonists(game, player.id, free.id, []);
        }).toThrow("Select at least one unit");
        expect(() => {
            dropColonists(game, player.id, 999, [1]);
        }).toThrow("Island not found");
        expect(() => {
            dropColonists(game, 42, free.id, [1]);
        }).toThrow("Player not found");
    });
});

describe("auto-colonise", () => {
    const options: TravelOptions = { oneShot: true, autoColonize: true, priorities: [] };

    it("lands the first colonist when the fleet reaches a free island", () => {
        const { game, player, home } = setup();
        const target = game.islands[2]!;
        target.x = 100;
        target.y = 0;
        const ids = unitIds(home);
        const travel = startTravel(game, player.id, home.id, ids, target.id, options);
        playUntil(game, travel.endTick);
        expect(target.ownerId).toBe(player.id);
        expect(target.population).toBe(5);
        expect(unitIds(target)).toEqual([ids[0]]);
    });

    it("does nothing without a colonist or without the option", () => {
        const { game, player, home } = setup();
        const target = game.islands[2]!;
        target.x = 100;
        target.y = 0;
        const [apicopter, balloon] = unitIds(home);
        const first = startTravel(game, player.id, home.id, [apicopter!], target.id, options);
        playUntil(game, first.endTick);
        const second = startTravel(game, player.id, home.id, [balloon!], target.id, {
            ...options,
            autoColonize: false,
        });
        playUntil(game, second.endTick);
        expect(target.ownerId).toBeNull();
        expect(unitIds(target)).toEqual([apicopter, balloon]);
    });

    it("does not land on an island the player already owns", () => {
        const { game, player, home } = setup();
        const target = game.islands[2]!;
        target.x = 100;
        target.y = 0;
        attachIslandToPlayer(game, player.id, target.id);
        const travel = startTravel(game, player.id, home.id, unitIds(home), target.id, options);
        playUntil(game, travel.endTick);
        expect(target.population).toBe(1);
        expect(unitIds(target)).toHaveLength(2);
    });
});

describe("scrapping units", () => {
    it("removes the units wherever they stand, for nothing", () => {
        const { game, player, home, free, apicopter } = setup();
        const material = player.material;
        const [homeApicopter] = unitIds(home);
        destroyUnits(game, player.id, [apicopter, homeApicopter!]);
        expect(unitIds(free)).toHaveLength(1);
        expect(unitIds(home)).toHaveLength(1);
        expect(player.material).toBe(material);
    });

    it("removes a fleet left empty", () => {
        const { game, player, free, apicopter, balloon } = setup();
        destroyUnits(game, player.id, [apicopter, balloon]);
        expect(free.fleets).toEqual([]);
    });

    it("refuses travelling units, unknown units and another player's units", () => {
        const { game, player, home, free, apicopter } = setup();
        startTravel(game, player.id, free.id, [apicopter], home.id, options());
        expect(() => {
            destroyUnits(game, player.id, [apicopter]);
        }).toThrow(`Unit ${apicopter.toString()} is travelling`);
        expect(() => {
            destroyUnits(game, player.id, [777]);
        }).toThrow("Unit 777 is not one of your units");
        const rival = addPlayer(game, "Rival", Race.RACE0);
        expect(() => {
            destroyUnits(game, rival.id, unitIds(home));
        }).toThrow("is not one of your units");
        expect(() => {
            destroyUnits(game, player.id, []);
        }).toThrow("Select at least one unit");
        expect(() => {
            destroyUnits(game, player.id, [1, 1]);
        }).toThrow("A unit is selected twice");
        expect(() => {
            destroyUnits(game, 42, [1]);
        }).toThrow("Player not found");
    });
});

function options(): TravelOptions {
    return { oneShot: true, autoColonize: false, priorities: [] };
}
