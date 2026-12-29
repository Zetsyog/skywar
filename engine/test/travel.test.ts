import { describe, expect, it } from "vitest";
import {
    BuildingCategory,
    BuildingType,
    PlayerStatus,
    Race,
    ShipStatus,
    ShipType,
    Technology,
    type TravelOptions,
} from "@skywar/common";
import { addPlayer, attachIslandToPlayer } from "../src/game.ts";
import { fleetOf } from "../src/island.ts";
import {
    addShipToIsland,
    cancelTravel,
    modifyTravel,
    playerUnits,
    startTravel,
    tick,
    travelTicksPerUnit,
} from "../src/rules/index.ts";
import type { Game, Island } from "../src/state.ts";
import { placeFinished, setupGame } from "./helpers.ts";

const ONE_WAY: TravelOptions = { oneShot: true, autoColonize: false, priorities: [] };

/**
 * Player 0 owns `home` (island 0) with an Apicopter and a Drakkar. `near` is 200 away and
 * free, `far` is 1000 away. With TIME_FACTOR 1 a distance unit takes 30 ticks at speed 1,
 * so the Apicopter (speed 200) reaches `near` in 30 ticks and the Drakkar (speed 100) in 60.
 */
function setup() {
    const { game, player, island: home } = setupGame();
    game.config.TIME_FACTOR = 1;
    const near = game.islands[1]!;
    const far = game.islands[2]!;
    for (const [island, x] of [
        [home, 0],
        [near, 200],
        [far, 1000],
    ] as const) {
        island.x = x;
        island.y = 0;
    }
    addShipToIsland(game, home, ShipType.APICOPTER);
    addShipToIsland(game, home, ShipType.DRAKKAR);
    const [apicopter, drakkar] = home.fleets[0]!.units.map((u) => u.id);
    return { game, player, home, near, far, apicopter: apicopter!, drakkar: drakkar! };
}

/** Run ticks until the tick `last` has been played */
function playUntil(game: Game, last: number) {
    while (game.currentTime <= last) tick(game);
}

const unitIds = (island: Island, ownerId = 0) => fleetOf(island, ownerId)?.units.map((u) => u.id) ?? [];

describe("sending a fleet", () => {
    it("takes the units off the island into a travel", () => {
        const { game, home, near, apicopter, drakkar } = setup();
        const travel = startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        expect(unitIds(home)).toEqual([drakkar]);
        expect(game.travels).toEqual([travel]);
        expect(travel).toMatchObject({
            ownerId: 0,
            originId: home.id,
            startId: home.id,
            destId: near.id,
            startTick: 0,
            endTick: 30,
            isReturning: false,
            options: ONE_WAY,
        });
        expect(travel.units.map((u) => u.id)).toEqual([apicopter]);
    });

    it("flies at the speed of its slowest unit", () => {
        const { game, home, near, apicopter, drakkar } = setup();
        expect(startTravel(game, 0, home.id, [apicopter, drakkar], near.id, ONE_WAY).endTick).toBe(60);
    });

    it("halves the speed of a unit with Parasite", () => {
        const { game, home, near, apicopter } = setup();
        fleetOf(home, 0)!.units[0]!.status.push(ShipStatus.PARASITE);
        expect(startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY).endTick).toBe(60);
    });

    it("is faster towards the player's own island with a Watch tower", () => {
        const { game, home, near, apicopter } = setup();
        attachIslandToPlayer(game, 0, near.id);
        placeFinished(near, BuildingType.WATCH_TOWER, 12, 12);
        // speed floor(200 × 1.3) = 260: round(200 / 260 × 30) = 23
        expect(startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY).endTick).toBe(23);
    });

    it("gets no Watch tower bonus towards another player's island", () => {
        const { game, home, near, apicopter } = setup();
        const rival = addPlayer(game, "Rival", Race.RACE0);
        attachIslandToPlayer(game, rival.id, near.id);
        placeFinished(near, BuildingType.WATCH_TOWER, 12, 12);
        expect(startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY).endTick).toBe(30);
    });

    it("takes at least one tick", () => {
        const { game, home, near, apicopter } = setup();
        game.config.TIME_FACTOR = 0.001;
        expect(startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY).endTick).toBe(1);
    });

    it("refuses a destination beyond the fleet's shortest range", () => {
        const { game, home, far, apicopter } = setup();
        expect(() => startTravel(game, 0, home.id, [apicopter], far.id, ONE_WAY)).toThrow(
            "Your fleet cannot reach this island (range 300, distance 1000)",
        );
        expect(unitIds(home)).toContain(apicopter);
        expect(game.travels).toEqual([]);
    });

    it("reaches farther with a technology that adds range", () => {
        const { game, home, apicopter } = setup();
        const island = game.islands[3]!;
        island.x = 350;
        island.y = 0;
        expect(() => startTravel(game, 0, home.id, [apicopter], island.id, ONE_WAY)).toThrow("cannot reach");
        game.players[0]!.technologies.push(Technology.ASTRONOMY);
        expect(startTravel(game, 0, home.id, [apicopter], island.id, ONE_WAY).destId).toBe(island.id);
    });

    it.each<[string, (s: ReturnType<typeof setup>) => void, string]>([
        ["no unit", (s) => startTravel(s.game, 0, s.home.id, [], s.near.id, ONE_WAY), "Select at least one unit"],
        [
            "the same unit twice",
            (s) => startTravel(s.game, 0, s.home.id, [s.apicopter, s.apicopter], s.near.id, ONE_WAY),
            "A unit is selected twice",
        ],
        [
            "a unit that is not there",
            (s) => startTravel(s.game, 0, s.home.id, [12345], s.near.id, ONE_WAY),
            "Unit 12345 is not one of your units on this island",
        ],
        [
            "an unknown island",
            (s) => startTravel(s.game, 0, 999, [s.apicopter], s.near.id, ONE_WAY),
            "Island not found",
        ],
        [
            "an unknown destination",
            (s) => startTravel(s.game, 0, s.home.id, [s.apicopter], 999, ONE_WAY),
            "Island not found",
        ],
        [
            "the island it is on",
            (s) => startTravel(s.game, 0, s.home.id, [s.apicopter], s.home.id, ONE_WAY),
            "The fleet is already on this island",
        ],
        [
            "an unknown player",
            (s) => startTravel(s.game, 42, s.home.id, [s.apicopter], s.near.id, ONE_WAY),
            "Player not found",
        ],
    ])("refuses to send %s", (_what, send, message) => {
        const s = setup();
        expect(() => {
            send(s);
        }).toThrow(message);
    });

    it("refuses to send a unit that is already travelling", () => {
        const { game, home, near, apicopter } = setup();
        startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        expect(() => startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY)).toThrow(
            `Unit ${apicopter.toString()} is travelling`,
        );
    });

    it("refuses to send another player's units", () => {
        const { game, home, near, apicopter } = setup();
        const rival = addPlayer(game, "Rival", Race.RACE0);
        expect(() => startTravel(game, rival.id, home.id, [apicopter], near.id, ONE_WAY)).toThrow(
            "is not one of your units on this island",
        );
    });

    it("still counts travelling units against the unit limit", () => {
        const { game, player, home, near, apicopter } = setup();
        const before = playerUnits(game, player);
        startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        expect(playerUnits(game, player)).toBe(before);
    });

    it("copies the options, so changing the request later changes nothing", () => {
        const { game, home, near, apicopter } = setup();
        const options: TravelOptions = { oneShot: false, autoColonize: false, priorities: [] };
        const travel = startTravel(game, 0, home.id, [apicopter], near.id, options);
        options.priorities.push(BuildingCategory.RESOURCE);
        expect(travel.options.priorities).toEqual([]);
    });
});

describe("arriving", () => {
    it("joins the fleet on the player's own island", () => {
        const { game, home, near, apicopter, drakkar } = setup();
        attachIslandToPlayer(game, 0, near.id);
        startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        playUntil(game, 29);
        expect(game.travels).toHaveLength(1);
        playUntil(game, 30);
        expect(game.travels).toEqual([]);
        expect(unitIds(near)).toEqual([apicopter]);
        expect(unitIds(home)).toEqual([drakkar]);
    });

    it("stays on a free island, from where it can be sent on", () => {
        const { game, home, near, apicopter } = setup();
        startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        playUntil(game, 30);
        expect(near.ownerId).toBeNull();
        expect(unitIds(near)).toEqual([apicopter]);

        const back = startTravel(game, 0, near.id, [apicopter], home.id, ONE_WAY);
        expect(back.originId).toBe(near.id);
    });

    it("goes back home from an island another player owns", () => {
        const { game, home, near, apicopter, drakkar } = setup();
        const rival = addPlayer(game, "Rival", Race.RACE0);
        attachIslandToPlayer(game, rival.id, near.id);
        const travel = startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        playUntil(game, 30);
        expect(travel).toMatchObject({
            startId: near.id,
            destId: home.id,
            startTick: 30,
            endTick: 60,
            isReturning: true,
        });
        expect(fleetOf(near, 0)).toBeUndefined();

        playUntil(game, 60);
        expect(game.travels).toEqual([]);
        expect(unitIds(home)).toEqual([drakkar, apicopter]);
    });

    it("goes back from a free island where another player's units stand", () => {
        const { game, home, near, apicopter } = setup();
        const rival = addPlayer(game, "Rival", Race.RACE0);
        // A Balloon does not shoot, and an Apicopter needs 5 rounds to bring it down
        near.fleets.push({ ownerId: rival.id, units: [{ id: 500, type: ShipType.BALLOON, life: 25, status: [] }] });
        const travel = startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        playUntil(game, 30);
        expect(travel.isReturning).toBe(true);
    });

    it("goes back to an origin the player does not own", () => {
        const { game, home, near, apicopter, drakkar } = setup();
        const rival = addPlayer(game, "Rival", Race.RACE0);
        attachIslandToPlayer(game, rival.id, near.id);
        const travel = startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        home.ownerId = null;
        playUntil(game, 30);
        expect(travel).toMatchObject({ startId: near.id, destId: home.id, endTick: 60, isReturning: true });
        expect(fleetOf(near, 0)).toBeUndefined();
        playUntil(game, 60);
        expect(game.travels).toEqual([]);
        expect(unitIds(home)).toEqual([drakkar, apicopter]);
    });

    it("does not colonise its free origin on the way back", () => {
        const { game, home, near } = setup();
        const rival = addPlayer(game, "Rival", Race.RACE0);
        attachIslandToPlayer(game, rival.id, near.id);
        addShipToIsland(game, home, ShipType.BALLOON);
        const balloon = unitIds(home).at(-1)!;
        const travel = startTravel(game, 0, home.id, [balloon], near.id, { ...ONE_WAY, autoColonize: true });
        home.ownerId = null;
        playUntil(game, travel.endTick);
        expect(travel.isReturning).toBe(true);
        playUntil(game, travel.endTick);
        expect(game.travels).toEqual([]);
        expect(home.ownerId).toBeNull();
        expect(unitIds(home)).toContain(balloon);
    });

    it("stays where it lands when its origin was lost on the way back", () => {
        const { game, home, near, apicopter, drakkar } = setup();
        const rival = addPlayer(game, "Rival", Race.RACE0);
        attachIslandToPlayer(game, rival.id, near.id);
        startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        playUntil(game, 30);
        home.ownerId = rival.id;
        playUntil(game, 60);
        expect(game.travels).toEqual([]);
        expect(unitIds(home)).toEqual([drakkar, apicopter]);
    });
});

describe("a continuous attack", () => {
    /** An Apicopter sent to `near`, held by a Balloon that does not shoot: 30 ticks each way */
    function attack(balloonLife = 25) {
        const s = setup();
        const rival = addPlayer(s.game, "Rival", Race.RACE0);
        const balloon = { id: 500, type: ShipType.BALLOON, life: balloonLife, status: [] };
        s.near.fleets.push({ ownerId: rival.id, units: [balloon] });
        const options = { ...ONE_WAY, oneShot: false, priorities: [BuildingCategory.DEFENSE] };
        const travel = startTravel(s.game, 0, s.home.id, [s.apicopter], s.near.id, options);
        return { ...s, rival, balloon, options, travel };
    }

    it("goes home after the fight, then leaves again and fights once more", () => {
        const { game, home, near, drakkar, balloon, options, travel } = attack();
        playUntil(game, 30);
        expect(travel).toMatchObject({ startId: near.id, destId: home.id, endTick: 60, isReturning: true });
        expect(fleetOf(near, 0)).toBeUndefined();
        const lifeLeft = balloon.life;
        expect(lifeLeft).toBeLessThan(25);

        playUntil(game, 59);
        expect(balloon.life).toBe(lifeLeft);
        playUntil(game, 60);
        expect(game.travels).toEqual([travel]);
        expect(unitIds(home)).toEqual([drakkar]);
        expect(travel).toMatchObject({
            originId: home.id,
            startId: home.id,
            destId: near.id,
            startTick: 60,
            endTick: 90,
            isReturning: false,
            options,
        });

        playUntil(game, 90);
        expect(balloon.life).toBeLessThan(lifeLeft);
    });

    it("stays on the island once it is free", () => {
        const { game, near, apicopter } = attack(1);
        playUntil(game, 30);
        expect(game.travels).toEqual([]);
        expect(unitIds(near)).toEqual([apicopter]);
    });

    it.each<[string, (s: ReturnType<typeof attack>) => void]>([
        ["its target is free", (s) => (s.near.fleets = [])],
        [
            "its target is now the player's",
            (s) => {
                s.near.fleets = [];
                attachIslandToPlayer(s.game, 0, s.near.id);
            },
        ],
        [
            "it was switched to one way",
            (s) => {
                modifyTravel(s.game, 0, s.travel.id, ONE_WAY);
            },
        ],
        ["its owner gave up", (s) => (s.game.players[0]!.status = PlayerStatus.ABANDON)],
    ])("lands back home when %s", (_what, change) => {
        const s = attack();
        playUntil(s.game, 30);
        change(s);
        playUntil(s.game, 60);
        expect(s.game.travels).toEqual([]);
        expect(unitIds(s.home)).toEqual([s.drakkar, s.apicopter]);
    });

    it("lands back home when it is called back", () => {
        const { game, home, apicopter, drakkar, travel } = attack();
        playUntil(game, 9);
        cancelTravel(game, 0, travel.id);
        expect(travel.options.oneShot).toBe(true);
        playUntil(game, 20);
        expect(game.travels).toEqual([]);
        expect(unitIds(home)).toEqual([drakkar, apicopter]);
    });

    it("goes back to an origin the player does not own, and lands there", () => {
        const { game, home, near, apicopter, drakkar } = attack();
        home.ownerId = null;
        playUntil(game, 30);
        expect(fleetOf(near, 0)).toBeUndefined();
        playUntil(game, 60);
        expect(game.travels).toEqual([]);
        expect(unitIds(home)).toEqual([drakkar, apicopter]);
    });
});

describe("cancelling a travel", () => {
    it("turns the fleet back where it is", () => {
        const { game, home, near, apicopter } = setup();
        const travel = startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        playUntil(game, 9);
        cancelTravel(game, 0, travel.id);
        // 10 ticks out of 30 flown: the way back is drawn from near, a third of it is left
        expect(travel).toMatchObject({
            startId: near.id,
            destId: home.id,
            startTick: -10,
            endTick: 20,
            isReturning: true,
        });
        playUntil(game, 20);
        expect(game.travels).toEqual([]);
        expect(unitIds(home)).toContain(apicopter);
    });

    it("refuses a fleet already on its way back", () => {
        const { game, home, near, apicopter } = setup();
        const travel = startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        cancelTravel(game, 0, travel.id);
        expect(() => {
            cancelTravel(game, 0, travel.id);
        }).toThrow("This fleet is already on its way back");
    });

    it("refuses when the player no longer owns the origin", () => {
        const { game, home, near, apicopter } = setup();
        const travel = startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        home.ownerId = null;
        expect(() => {
            cancelTravel(game, 0, travel.id);
        }).toThrow("You no longer own the island this fleet left from");
    });

    it("refuses another player's travel or an unknown one", () => {
        const { game, home, near, apicopter } = setup();
        const travel = startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        const rival = addPlayer(game, "Rival", Race.RACE0);
        expect(() => {
            cancelTravel(game, rival.id, travel.id);
        }).toThrow("Travel not found");
        expect(() => {
            cancelTravel(game, 0, 999);
        }).toThrow("Travel not found");
    });
});

describe("changing a travel's orders", () => {
    it("replaces the options of the player's travel", () => {
        const { game, home, near, apicopter } = setup();
        const travel = startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        modifyTravel(game, 0, travel.id, {
            oneShot: false,
            autoColonize: true,
            priorities: [BuildingCategory.CONSTRUCTION, BuildingCategory.RESOURCE],
        });
        expect(travel.options).toEqual({
            oneShot: false,
            autoColonize: true,
            priorities: [BuildingCategory.CONSTRUCTION, BuildingCategory.RESOURCE],
        });
    });

    it("refuses another player's travel", () => {
        const { game, home, near, apicopter } = setup();
        const travel = startTravel(game, 0, home.id, [apicopter], near.id, ONE_WAY);
        const rival = addPlayer(game, "Rival", Race.RACE0);
        expect(() => {
            modifyTravel(game, rival.id, travel.id, ONE_WAY);
        }).toThrow("Travel not found");
    });
});

describe("travelTicksPerUnit", () => {
    it("is a cycle times TRAVEL_TIME_RATIO", () => {
        const { game } = setup();
        expect(travelTicksPerUnit(game.config)).toBe(10 * 1 * 3);
    });
});
