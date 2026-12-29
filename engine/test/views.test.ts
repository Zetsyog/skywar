import { describe, expect, it } from "vitest";
import {
    BuildingCategory,
    BuildingType,
    IslandNewsKind,
    Race,
    ShipCapacityType,
    ShipType,
    Technology,
    Tile,
} from "@skywar/common";
import { addPlayer, attachIslandToPlayer } from "../src/game.ts";
import { addUnits } from "../src/island.ts";
import {
    addShipToIsland,
    cycleTicks,
    enqueueBuildingOrder,
    productionDuration,
    resolveFight,
    startTravel,
    tick,
} from "../src/rules/index.ts";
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
        expect(view.fleets[0]?.units).toHaveLength(1);
        expect(view.availableConstructions.length).toBeGreaterThan(0);
        expect(view.owner).toEqual({
            id: owner.id,
            name: owner.name,
            race: owner.race,
            status: owner.status,
            frags: 0,
            power: 0,
        });
    });

    it("shows unit stats as the owner's technologies make them", () => {
        const { game, owner, island } = setup();
        owner.technologies.push(Technology.HELICE, Technology.PARACHUTE);
        const [unit] = islandView(game, island, owner).attributes.fleets[0]!.units;
        expect(unit).toMatchObject({ type: ShipType.APICOPTER, life: 20, maxLife: 20, speed: 300, range: 300 });
        expect(unit!.capacities).toEqual([{ kind: ShipCapacityType.COLONIZATION, n: 0 }]);
        expect(unit!.status).toEqual([]);
    });

    it("lists every construction of the player's race with what it lacks", () => {
        const { game, owner, island } = setup();
        const orders = islandView(game, island, owner).attributes.availableConstructions;
        const byType = new Map(orders.map((o) => [o.type, o]));
        expect(byType.get(BuildingType.FIELD)?.lacks).toEqual([]);
        // already built, and unique
        expect(byType.get(BuildingType.TOWNHALL)?.lacks).toEqual([{ kind: "unique" }]);
        // its Weaver is in the yard: it can be ordered, and waits for it
        expect(byType.get(BuildingType.WINDMILL)?.lacks).toEqual([]);
        expect(byType.get(BuildingType.WINDMILL)?.waits).toEqual([{ kind: "building", building: BuildingType.WEAVER }]);
        expect(byType.get(BuildingType.CANON)?.lacks).toEqual([
            { kind: "technology", technology: Technology.CANON_POWDER },
        ]);
        expect(byType.get(ShipType.APICOPTER)?.lacks).toEqual([{ kind: "building", building: BuildingType.WORKSHOP }]);
        expect(orders.some((o) => o.type === BuildingType.TEMPLE)).toBe(false);
    });

    it("lists what a construction would wait for: resources, population and the unit limit", () => {
        const { game, owner, island } = setup();
        placeFinished(island, BuildingType.WORKSHOP, 30, 30);
        owner.material = 10;
        owner.ether = 0;
        island.population = 0;
        let orders = islandView(game, island, owner).attributes.availableConstructions;
        expect(orders.find((o) => o.type === BuildingType.FIELD)?.lacks).toEqual([]);
        expect(orders.find((o) => o.type === BuildingType.FIELD)?.waits).toEqual([
            { kind: "resources", missing: { material: 5, ether: 0, population: 0 } },
            { kind: "population" },
        ]);
        island.placedBuildings = island.placedBuildings.filter((b) => b.type !== BuildingType.TOWNHALL);
        orders = islandView(game, island, owner).attributes.availableConstructions;
        expect(orders.find((o) => o.type === ShipType.APICOPTER)?.waits).toContainEqual({ kind: "unitLimit" });
    });

    it("says what the head of the yard waits for, and nothing for the items behind it", () => {
        const { game, owner, island } = setup();
        const waits = () => islandView(game, island, owner).attributes.yard.map((c) => c.waits);
        owner.material = 0;
        owner.ether = 1000;
        enqueueBuildingOrder(game, 0, 0, BuildingType.FIELD, 24, 24);
        enqueueBuildingOrder(game, 0, 0, BuildingType.FIELD, 28, 28);
        expect(waits()).toEqual([[], [], []]); // the weaver is started
        island.yard.shift();
        expect(waits()).toEqual([[{ kind: "resources", missing: { material: 15, ether: 0, population: 0 } }], []]);
    });

    it("tells which yard items are started, paused and how far they are", () => {
        const { game, owner, island } = setup();
        game.config.TIME_FACTOR = 1; // long enough to stay in progress
        tick(game);
        let [weaver] = islandView(game, island, owner).attributes.yard;
        expect(weaver).toMatchObject({ started: true, paused: false, x: 20, y: 20 });
        expect(weaver!.progress).toBeGreaterThan(0);
        island.population = 0;
        [weaver] = islandView(game, island, owner).attributes.yard;
        expect(weaver!.paused).toBe(true);
    });

    it("shows the owner the ruins", () => {
        const { game, owner, rival, island } = setup();
        island.ruins.push({ type: BuildingType.FARM, x: 3, y: 4 });
        expect(islandView(game, island, owner).attributes.ruins).toEqual([{ type: BuildingType.FARM, x: 3, y: 4 }]);
        expect(islandView(game, island, rival).attributes.ruins).toEqual([]);
    });

    it("shows other players only the position, shape, name and owner", () => {
        const { game, owner, rival, island } = setup();
        const view = islandView(game, island, rival).attributes;
        expect(view).toEqual({
            name: island.name,
            x: island.x,
            y: island.y,
            grid: island.grid,
            owner: { id: owner.id, name: owner.name, race: owner.race, status: owner.status, frags: 0, power: 0 },
            population: 0,
            food: 0,
            attack: 0,
            defense: 0,
            view: 0,
            availableConstructions: [],
            placedBuildings: [],
            ruins: [],
            fleets: [],
            events: [],
            yard: [],
            growth: null,
            seenAt: null,
        });
    });

    it("gives the yard counters: expected start and end of the started item, -1 for queued ones", () => {
        const { game, owner, island } = setup();
        enqueueBuildingOrder(game, 0, 0, BuildingType.WORKSHOP, 24, 24);
        game.config.TIME_FACTOR = 1; // long enough to stay in progress
        tick(game);
        const duration = productionDuration(game, island, island.yard[0]!);
        const remaining = Math.ceil((1 - island.yard[0]!.progress) * duration);
        expect(islandView(game, island, owner).attributes.yard.map((c) => c.counter)).toEqual([
            { start: game.currentTime + remaining - duration, end: game.currentTime + remaining },
            { start: -1, end: -1 + productionDuration(game, island, island.yard[1]!) },
        ]);
    });

    it("shows the owner the island news", () => {
        const { game, owner, rival, island } = setup();
        island.news.push({ tick: 3, kind: IslandNewsKind.STARVATION });
        expect(islandView(game, island, owner).attributes.events).toEqual([
            { tick: 3, kind: IslandNewsKind.STARVATION },
        ]);
        expect(islandView(game, island, rival).attributes.events).toEqual([]);
    });

    it("shows every fleet to the owner and to a visitor with units there", () => {
        const { game, owner, rival, island } = setup();
        addUnits(island, rival.id, [{ id: 99, type: ShipType.DRAKKAR, life: 60, status: [] }]);
        const ownerView = islandView(game, island, owner).attributes.fleets;
        expect(ownerView.map((f) => f.ownerId)).toEqual([owner.id, rival.id]);
        const rivalView = islandView(game, island, rival).attributes;
        expect(rivalView.fleets.map((f) => f.ownerId)).toEqual([owner.id, rival.id]);
        expect(rivalView.placedBuildings.map((b) => b.type)).toEqual([BuildingType.TOWNHALL, BuildingType.WEAVER]);
        expect(rivalView.population).toBe(0);
        expect(rivalView.yard).toEqual([]);
    });

    it("tells each player who they are", () => {
        const { game, owner, rival } = setup();
        expect(gameView(game, owner).attributes.playerId).toBe(owner.id);
        expect(gameView(game, rival).attributes.playerId).toBe(rival.id);
    });

    it("gives copies, so changing a view does not change the game", () => {
        const { game, owner, island } = setup();
        const view = islandView(game, island, owner).attributes;
        view.placedBuildings[0]!.life = -1;
        view.fleets[0]!.units[0]!.life = -1;
        expect(island.placedBuildings[0]!.life).not.toBe(-1);
        expect(island.fleets[0]!.units[0]!.life).not.toBe(-1);
    });
});

describe("game view", () => {
    it("shows each player their own resources only", () => {
        const { game, owner, rival } = setup();
        owner.research = [];
        rival.research = [];
        expect(gameView(game, owner).attributes.playerResources).toEqual({
            material: owner.material,
            ether: 400,
            units: 1,
            maxUnits: 20,
            income: { material: 7, ether: 0 },
            technologies: [],
            targetPercents: [],
            research: [],
            researchRate: 1,
            disabledTechnologies: [],
        });
        expect(gameView(game, rival).attributes.playerResources).toEqual({
            material: 11,
            ether: 22,
            units: 0,
            maxUnits: 0,
            income: { material: 0, ether: 0 },
            technologies: [],
            targetPercents: [],
            research: [],
            researchRate: 1,
            disabledTechnologies: [],
        });
    });

    it("shows each player their own travels, with what the client needs to draw them", () => {
        const { game, owner, rival, island } = setup();
        const dest = game.islands[1]!;
        dest.x = island.x + 100;
        dest.y = island.y;
        const options = { oneShot: true, autoColonize: false, priorities: [] };
        const travel = startTravel(game, owner.id, island.id, [island.fleets[0]!.units[0]!.id], dest.id, options);
        const view = gameView(game, owner).attributes;
        expect(view.travels).toEqual([
            {
                id: travel.id,
                ownerId: owner.id,
                units: [expect.objectContaining({ type: ShipType.APICOPTER, speed: 200, range: 300 })],
                originId: island.id,
                startId: island.id,
                destId: dest.id,
                move: { start: travel.startTick, end: travel.endTick },
                isReturning: false,
                options,
                attributes: [],
            },
        ]);
        expect(view.travelTicksPerUnit).toBeCloseTo(10 * game.config.TIME_FACTOR * 3);
        expect(view.researchTicksPerTime).toBeCloseTo(game.config.TIME_FACTOR);
        expect(gameView(game, rival).attributes.travels).toEqual([]);
    });

    it("never leaks another player's yard, fleet or buildings", () => {
        const { game, owner, rival } = setup();
        const view = gameView(game, rival);
        for (const island of view.attributes.islands) {
            expect(island.attributes.yard).toEqual([]);
            expect(island.attributes.fleets).toEqual([]);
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
        expect(view.cycleTicks).toBe(cycleTicks(game.config));
        expect(view.currentTime).toBe(game.currentTime);
    });
});

describe("fog of war", () => {
    /** Player 0 on island 0 at (0, 0), the rival on island 1 at (200, 0) with a building and a fleet */
    function setupRivals() {
        const { game, owner, rival, island } = setup();
        const far = game.islands[1]!;
        attachIslandToPlayer(game, rival.id, far.id);
        island.x = 0;
        island.y = 0;
        far.x = 200;
        far.y = 0;
        far.population = 4;
        far.grid = far.grid.map((col) => col.map(() => Tile.DIRT));
        placeFinished(far, BuildingType.FARM, 12, 12);
        addUnits(far, rival.id, [{ id: 77, type: ShipType.DRAKKAR, life: 60, status: [] }]);
        // Every other island out of the way
        for (const other of game.islands.slice(2)) {
            other.x = 5000;
            other.y = 5000;
        }
        return { game, owner, rival, island, far };
    }

    it("gives the owner the island's view range: 100, and 300 with a finished Watch tower", () => {
        const { game, owner, island } = setupRivals();
        expect(islandView(game, island, owner).attributes.view).toBe(100);
        placeFinished(island, BuildingType.WATCH_TOWER, 5, 5);
        expect(islandView(game, island, owner).attributes.view).toBe(300);
    });

    it("hides another island's buildings and fleets out of view range", () => {
        const { game, owner, far } = setupRivals();
        const view = islandView(game, far, owner).attributes;
        expect(view.placedBuildings).toEqual([]);
        expect(view.fleets).toEqual([]);
        expect(view.view).toBe(0);
    });

    it("shows another island's buildings, ruins and fleets in view range, but not its people or yard", () => {
        const { game, owner, rival, island, far } = setupRivals();
        placeFinished(island, BuildingType.WATCH_TOWER, 5, 5);
        far.ruins.push({ type: BuildingType.FIELD, x: 3, y: 3 });
        rival.material = 1000;
        enqueueBuildingOrder(game, rival.id, far.id, BuildingType.WEAVER, 20, 20);
        const view = islandView(game, far, owner).attributes;
        expect(view.placedBuildings.map((b) => [b.type, b.progress < 1])).toEqual([
            [BuildingType.FARM, false],
            [BuildingType.WEAVER, true],
        ]);
        expect(view.ruins).toHaveLength(1);
        expect(view.fleets.map((f) => f.units.map((u) => u.id))).toEqual([[77]]);
        expect(view.population).toBe(0);
        expect(view.food).toBe(0);
        expect(view.yard).toEqual([]);
    });

    it("does not count an unfinished Watch tower", () => {
        const { game, owner, island, far } = setupRivals();
        placeFinished(island, BuildingType.WATCH_TOWER, 5, 5);
        island.placedBuildings.at(-1)!.progress = 0.5;
        expect(islandView(game, far, owner).attributes.placedBuildings).toEqual([]);
    });

    it("shows another player's travel once it flies into view range, without its orders", () => {
        const { game, owner, rival, island, far } = setupRivals();
        const options = { oneShot: true, autoColonize: true, priorities: [BuildingCategory.DEFENSE] };
        const travel = startTravel(game, rival.id, far.id, [77], island.id, options);
        expect(gameView(game, owner).attributes.travels).toEqual([]);
        // Halfway, it is 100 away from island 0
        game.currentTime = Math.ceil((travel.startTick + travel.endTick) / 2);
        const [seen] = gameView(game, owner).attributes.travels;
        expect(seen).toMatchObject({
            id: travel.id,
            ownerId: rival.id,
            originId: far.id,
            startId: far.id,
            destId: island.id,
            options: { oneShot: false, autoColonize: false, priorities: [] },
        });
        expect(seen!.units.map((u) => u.id)).toEqual([77]);
        // Its owner still sees the real orders
        expect(gameView(game, rival).attributes.travels[0]?.options).toEqual(options);
    });
});

describe("island memory", () => {
    /** The rival's island 1 is 200 away from player 0's island 0: in sight only with a Watch tower */
    function setupMemory() {
        const { game, owner, rival, island } = setup();
        const far = game.islands[1]!;
        attachIslandToPlayer(game, rival.id, far.id);
        Object.assign(island, { x: 0, y: 0 });
        Object.assign(far, { x: 200, y: 0, population: 4 });
        far.grid = far.grid.map((col) => col.map(() => Tile.DIRT));
        placeFinished(far, BuildingType.FARM, 12, 12);
        for (const other of game.islands.slice(2)) Object.assign(other, { x: 5000, y: 5000 });
        placeFinished(island, BuildingType.WATCH_TOWER, 5, 5);
        return { game, owner, rival, island, far };
    }

    it("shows an island out of sight as it was last seen, with when", () => {
        const { game, owner, island, far } = setupMemory();
        tick(game);
        expect(owner.memory[far.id]?.tick).toBe(0);
        expect(islandView(game, far, owner).attributes.seenAt).toBeNull();

        // Out of sight: a new building is not seen, the old view is kept
        island.placedBuildings = island.placedBuildings.filter((b) => b.type !== BuildingType.WATCH_TOWER);
        placeFinished(far, BuildingType.WEAVER, 20, 20);
        tick(game);
        const view = islandView(game, far, owner).attributes;
        expect(view.seenAt).toBe(0);
        expect(view.placedBuildings.map((b) => b.type)).toEqual([BuildingType.FARM]);
        expect(view.fleets).toEqual([]);
        expect(view.population).toBe(0);
    });

    it("refreshes the memory while the island is in sight", () => {
        const { game, owner, far } = setupMemory();
        tick(game);
        placeFinished(far, BuildingType.WEAVER, 20, 20);
        tick(game);
        expect(owner.memory[far.id]?.tick).toBe(1);
        expect(owner.memory[far.id]?.placedBuildings).toHaveLength(2);
    });

    it("never remembers the player's own islands, nor what was never seen", () => {
        const { game, owner, island, far } = setupMemory();
        island.placedBuildings = island.placedBuildings.filter((b) => b.type !== BuildingType.WATCH_TOWER);
        tick(game);
        expect(owner.memory).toEqual({});
        expect(islandView(game, far, owner).attributes).toMatchObject({ placedBuildings: [], seenAt: null });
    });

    it("lets both players remember the island as a fight left it", () => {
        const { game, owner, rival, island, far } = setupMemory();
        island.placedBuildings = island.placedBuildings.filter((b) => b.type !== BuildingType.WATCH_TOWER);
        game.currentTime = 7;
        const orders = { priorities: [], autoColonize: false, attributes: [] };
        resolveFight(game, owner.id, far, [{ id: 90, type: ShipType.APICOPTER, life: 1, status: [] }], orders);
        expect(owner.memory[far.id]).toMatchObject({ tick: 7, placedBuildings: [{ type: BuildingType.FARM }] });
        // The defender still owns it, so it needs no memory
        expect(rival.memory[far.id]).toBeUndefined();
    });
});
