import seedrandom from "seedrandom";
import { describe, expect, it } from "vitest";
import {
    BuildingCategory,
    BuildingType,
    GameEventKind,
    GameStatus,
    getBuildingDef,
    getShipDef,
    IslandNewsKind,
    PlayerStatus,
    Race,
    ShipStatus,
    ShipType,
    Technology,
} from "@skywar/common";
import { addPlayer, attachIslandToPlayer, newUnitId } from "../src/game.ts";
import { addUnits, fleetOf } from "../src/island.ts";
import {
    buildingArmor,
    createFighter,
    createTargetTable,
    fireArchimortar,
    halvePriorities,
    POPULATION,
    randomTarget,
    removeTarget,
    resolveFight,
    startTravel,
    tick,
    updatePlayerStatuses,
    updateSieges,
    updateTravels,
    updateUnitStatuses,
    type FightOrders,
} from "../src/rules/index.ts";
import type { Game, Island, Unit } from "../src/state.ts";
import { fightView, islandView } from "../src/views.ts";
import { placeFinished, setupGame } from "./helpers.ts";

const ORDERS: FightOrders = { priorities: [], autoColonize: false, attributes: [] };

/**
 * Player 0 (attacker) owns island 0. Player 1 (defender) owns island 1, 100 away, with
 * `population` inhabitants and no building.
 */
function setup(population = 1) {
    const { game, player: attacker, island: home } = setupGame();
    const defender = addPlayer(game, "Defender", Race.RACE0);
    const target = game.islands[1]!;
    attachIslandToPlayer(game, defender.id, target.id);
    target.population = population;
    home.x = 0;
    home.y = 0;
    target.x = 100;
    target.y = 0;
    return { game, attacker, defender, home, target };
}

function units(game: Game, type: ShipType, count: number, life?: number): Unit[] {
    const lifeOf = { [ShipType.APICOPTER]: 20, [ShipType.DRAKKAR]: 60, [ShipType.GHOST]: 20 } as Record<string, number>;
    return Array.from({ length: count }, () => ({
        id: newUnitId(game),
        type,
        life: life ?? lifeOf[type] ?? 100,
        status: [],
    }));
}

function station(island: Island, ownerId: number, list: Unit[]) {
    addUnits(island, ownerId, list);
    return list;
}

describe("a fight between ships", () => {
    it("does power + raid − armour to the other side's ships", () => {
        const { game, target } = setup(0);
        // A Drakkar (armour 1) takes 5 − 1 = 4 from each Apicopter
        const [drakkar] = station(target, 1, units(game, ShipType.DRAKKAR, 1));
        const attackers = units(game, ShipType.APICOPTER, 2);
        resolveFight(game, 0, target, attackers, ORDERS);
        expect(drakkar!.life).toBe(60 - 8);
        // The Drakkar shoots one Apicopter for 15
        expect(attackers.map((u) => u.life).sort((a, b) => a - b)).toEqual([5, 20]);
    });

    it("takes dead units off the island and returns only the arriving survivors", () => {
        const { game, target } = setup(0);
        station(target, 1, units(game, ShipType.APICOPTER, 1, 1));
        const attackers = units(game, ShipType.DRAKKAR, 1);
        const result = resolveFight(game, 0, target, attackers, ORDERS);
        expect(fleetOf(target, 1)).toBeUndefined();
        expect(result.survivors).toEqual(attackers);
    });

    it("lets units with initiative strike first", () => {
        const { game, target } = setup(0);
        // The Ghost (initiative) kills the Apicopter before it can shoot
        station(target, 1, units(game, ShipType.APICOPTER, 1, 10));
        const [ghost] = units(game, ShipType.GHOST, 1);
        resolveFight(game, 0, target, [ghost!], ORDERS);
        expect(ghost!.life).toBe(20);
    });

    it("brings the attacker's units already on the island into the attack", () => {
        const { game, target } = setup(0);
        station(target, 1, units(game, ShipType.DRAKKAR, 1));
        const [waiting] = station(target, 0, units(game, ShipType.APICOPTER, 1));
        resolveFight(game, 0, target, [], ORDERS);
        expect(fleetOf(target, 1)?.units[0]?.life).toBe(56);
        expect(waiting!.life).toBe(5);
    });

    it("poisons nothing and gives GRAVEYARD ether for each lost unit", () => {
        const { game, defender, target } = setup(0);
        defender.technologies.push(Technology.GRAVEYARD);
        const etherBefore = defender.ether;
        station(target, 1, units(game, ShipType.GHOST, 1, 1));
        resolveFight(game, 0, target, units(game, ShipType.DRAKKAR, 1), ORDERS);
        // A Ghost costs 50 ether: 20% back
        expect(defender.ether).toBe(etherBefore + 10);
    });

    it("can be replayed from the same random state", () => {
        const { game, target } = setup(5);
        placeFinished(target, BuildingType.TOWNHALL, 12, 12);
        station(target, 1, units(game, ShipType.DRAKKAR, 3));
        const copy = JSON.parse(JSON.stringify(game)) as Game;
        const run = (g: Game) => {
            const result = resolveFight(g, 0, g.islands[1]!, units(g, ShipType.APICOPTER, 6), ORDERS);
            return { result, island: g.islands[1], fights: g.outbox.fights };
        };
        expect(run(copy)).toEqual(run(game));
    });
});

describe("attacking an island", () => {
    it("kills an inhabitant per 10 × defence damage, and razes the island once nobody is left", () => {
        const { game, target } = setup(2);
        // Two Drakkars do 30 damage to the population (defence 1): both inhabitants die
        resolveFight(game, 0, target, units(game, ShipType.DRAKKAR, 2), ORDERS);
        expect(target.population).toBe(0);
        expect(target.ownerId).toBeNull();
        expect(game.events).toContainEqual(
            expect.objectContaining({ kind: GameEventKind.ISLE_RAZED, playerId: 0, victimId: 1 }),
        );
        expect(target.news.map((n) => n.kind)).toEqual([IslandNewsKind.DEFEAT, IslandNewsKind.ATTACK]);
    });

    it("has the inhabitants shoot back for the island's attack", () => {
        const { game, target } = setup(3);
        placeFinished(target, BuildingType.TOWNHALL, 12, 12);
        target.placedBuildings[0]!.life = 300;
        const [drakkar] = units(game, ShipType.DRAKKAR, 1);
        resolveFight(game, 0, target, [drakkar!], ORDERS);
        // three inhabitants, attack 1, against armour 1: nothing
        expect(drakkar!.life).toBe(60);
        const [apicopter] = units(game, ShipType.APICOPTER, 1);
        resolveFight(game, 0, target, [apicopter!], ORDERS);
        expect(apicopter!.life).toBeLessThan(20);
    });

    it("has defensive buildings shoot attackers without stealth", () => {
        const { game, target } = setup(0);
        placeFinished(target, BuildingType.TOWNHALL, 12, 12);
        placeFinished(target, BuildingType.CANON, 15, 15);
        for (const b of target.placedBuildings) b.life = 300;
        const [ghost] = units(game, ShipType.GHOST, 1);
        const [drakkar] = units(game, ShipType.DRAKKAR, 1);
        resolveFight(game, 0, target, [ghost!, drakkar!], ORDERS);
        expect(ghost!.life).toBe(20);
        // The Canon does 20 − 1
        expect(drakkar!.life).toBe(60 - 19);
    });

    it("destroys the townhall: a frag, the island razed and its buildings left as ruins", () => {
        const { game, attacker, target } = setup(5);
        placeFinished(target, BuildingType.TOWNHALL, 12, 12);
        placeFinished(target, BuildingType.WEAVER, 15, 15);
        resolveFight(game, 0, target, units(game, ShipType.DRAKKAR, 3), {
            ...ORDERS,
            priorities: [BuildingCategory.MAIN],
        });
        // placeFinished buildings have 1 life: the first hit destroys them
        expect(target.ownerId).toBeNull();
        expect(attacker.frags).toBe(1);
        expect(game.events).toContainEqual(
            expect.objectContaining({ kind: GameEventKind.FRAG, playerId: 0, victimId: 1 }),
        );
        expect(target.placedBuildings).toEqual([]);
        expect(target.ruins.map((r) => r.type).sort()).toEqual([BuildingType.TOWNHALL, BuildingType.WEAVER]);
    });

    it("takes the island with INVASION, with a Fort where the townhall stood", () => {
        const { game, attacker, target } = setup(0);
        attacker.technologies.push(Technology.INVASION);
        placeFinished(target, BuildingType.TOWNHALL, 12, 12);
        resolveFight(game, 0, target, units(game, ShipType.DRAKKAR, 1), ORDERS);
        expect(target.ownerId).toBe(0);
        expect(target.population).toBe(1);
        expect(target.placedBuildings).toMatchObject([{ type: BuildingType.FORT, x: 12, y: 12, progress: 1 }]);
    });

    it("gives PILLAGE a quarter of a destroyed building's cost", () => {
        const { game, attacker, target } = setup(0);
        attacker.technologies.push(Technology.PILLAGE);
        placeFinished(target, BuildingType.TOWNHALL, 12, 12);
        const before = attacker.material;
        resolveFight(game, 0, target, units(game, ShipType.DRAKKAR, 1), ORDERS);
        // the townhall costs 250 material
        expect(attacker.material).toBe(before + 63);
    });

    it("drops bombs on buildings after the fight", () => {
        const { game, target } = setup(0);
        placeFinished(target, BuildingType.TOWNHALL, 12, 12);
        target.placedBuildings[0]!.life = 300;
        const [bomber] = units(game, ShipType.BOMBER, 1, 25);
        resolveFight(game, 0, target, [bomber!], ORDERS);
        // A Bomber has no power: only its bomb (40) hits
        expect(target.placedBuildings[0]!.life).toBe(260);
    });

    it("keeps the damage done to a building under construction", () => {
        const { game, target } = setup(5);
        target.yard.push({
            id: 0,
            kind: "building",
            type: BuildingType.TOWNHALL,
            x: 12,
            y: 12,
            started: true,
            progress: 0.5,
            cost: { material: 0, ether: 0, population: 0 },
        });
        target.placedBuildings.push({
            type: BuildingType.TOWNHALL,
            size: 2,
            x: 12,
            y: 12,
            id: 77,
            life: 150,
            maxLife: 300,
            progress: 0.5,
        });
        target.population = 0;
        resolveFight(game, 0, target, units(game, ShipType.DRAKKAR, 1), ORDERS);
        expect(target.yard[0]).toMatchObject({ damage: 15 });
        expect(target.placedBuildings[0]!.life).toBe(135);
        const news = target.news.at(-1);
        expect(news?.kind === IslandNewsKind.ATTACK && news.attack.yardDamage).toBe(15);
    });

    it("lands a colonist when it wins a free island with auto-colonise", () => {
        const { game, target } = setup();
        target.ownerId = null;
        target.population = 0;
        station(target, 1, units(game, ShipType.APICOPTER, 1, 1));
        const [balloon] = units(game, ShipType.BALLOON, 1, 25);
        const [drakkar] = units(game, ShipType.DRAKKAR, 1);
        const result = resolveFight(game, 0, target, [balloon!, drakkar!], { ...ORDERS, autoColonize: true });
        expect(result).toMatchObject({ victory: true, colonized: true });
        expect(result.survivors).toEqual([drakkar]);
        expect(target.ownerId).toBe(0);
        expect(target.population).toBe(getShipDef(ShipType.BALLOON)!.cost.population);
    });

    it("applies STAKES to every attacker after the fight", () => {
        const { game, defender, target } = setup(0);
        defender.technologies.push(Technology.STAKES);
        placeFinished(target, BuildingType.TOWNHALL, 12, 12);
        target.placedBuildings[0]!.life = 300;
        const [drakkar] = units(game, ShipType.DRAKKAR, 1);
        resolveFight(game, 0, target, [drakkar!], ORDERS);
        expect(drakkar!.life).toBe(60 - 4);
    });
});

describe("fight reports", () => {
    it("keeps the history and tells both players", () => {
        const { game, attacker, defender, target } = setup(0);
        station(target, 1, units(game, ShipType.APICOPTER, 1));
        const result = resolveFight(game, 0, target, units(game, ShipType.DRAKKAR, 1), ORDERS);
        expect(result.fightId).toBe(0);
        const record = game.outbox.fights[0]!;
        expect(record).toMatchObject({ islandId: target.id, attackerId: 0, defenderId: 1 });
        expect(record.history[0]).toMatchObject({ kind: "assault" });

        expect(fightView(record, attacker)?.attributes.history).toEqual(record.history);
        expect(fightView(record, defender)).not.toBeNull();
        const outsider = addPlayer(game, "Outsider", Race.RACE0);
        expect(fightView(record, outsider)).toBeNull();

        const fightIds = (viewer: typeof attacker) =>
            islandView(game, target, viewer).attributes.events.map((n) =>
                n.kind === IslandNewsKind.ATTACK ? n.attack.fightId : null,
            );
        expect(fightIds(attacker)).toContain(0);
        expect(fightIds(defender)).toContain(0);
        expect(islandView(game, target, outsider).attributes.events).toEqual([]);
    });
});

describe("the target table", () => {
    const building = (type: BuildingType, id: number) => ({
        type,
        size: 1,
        x: 0,
        y: id,
        id,
        life: 10,
        maxLife: 10,
        progress: 1,
    });

    it("groups the priorities by percent and puts the rest last", () => {
        const weaver = building(BuildingType.WEAVER, 1);
        const canon = building(BuildingType.CANON, 2);
        const table = createTargetTable([weaver, canon], [BuildingCategory.DEFENSE], [60], 3);
        expect(table.groups.map((g) => g.percent)).toEqual([60, 0]);
        expect(table.groups[0]!.targets).toEqual([{ kind: "building", building: canon }]);
        expect(table.groups[1]!.targets).toEqual([{ kind: "building", building: weaver }, POPULATION]);

        halvePriorities(table);
        expect(table.groups.map((g) => g.percent)).toEqual([30, 0]);
        removeTarget(table, { kind: "building", building: canon });
        expect(table.groups).toHaveLength(1);
        expect(randomTarget(table, seedrandom("targets"))).not.toBeNull();
        removeTarget(table, { kind: "building", building: weaver });
        removeTarget(table, POPULATION);
        expect(randomTarget(table, seedrandom("targets"))).toBeNull();
    });
});

describe("every cycle", () => {
    it("besieging fleets attack again until the island is free", () => {
        const { game, target } = setup(0);
        placeFinished(target, BuildingType.TOWNHALL, 12, 12);
        target.placedBuildings[0]!.life = 100;
        const fleet = { ownerId: 0, units: units(game, ShipType.DRAKKAR, 2) };
        target.fleets.push({ ...fleet, siege: { oneShot: false, autoColonize: false, priorities: [] } });
        updateSieges(game);
        expect(target.placedBuildings[0]!.life).toBe(70);
        for (let i = 0; i < 3; i++) updateSieges(game);
        expect(target.ownerId).toBeNull();
        expect(fleetOf(target, 0)?.siege).toBeUndefined();
    });

    it("poison takes a life point, never the last", () => {
        const { game, home } = setup();
        const [a, b] = station(home, 0, units(game, ShipType.APICOPTER, 2));
        a!.status.push(ShipStatus.POISON);
        b!.status.push(ShipStatus.POISON);
        b!.life = 1;
        updateUnitStatuses(game);
        expect([a!.life, b!.life]).toEqual([19, 1]);
    });

    it("the Archimortar hits the nearest enemy island in range", () => {
        const { game, attacker, home, target } = setup();
        placeFinished(target, BuildingType.WEAVER, 12, 12);
        target.placedBuildings[0]!.life = 100;
        fireArchimortar(game, attacker, home);
        expect(target.placedBuildings[0]!.life).toBe(70);
        expect(target.news.at(-1)?.kind).toBe(IslandNewsKind.ARCHIMORTAR);

        target.x = 400;
        fireArchimortar(game, attacker, home);
        expect(target.placedBuildings[0]!.life).toBe(70);
    });

    it("the Archimortar razes the island when it destroys the townhall", () => {
        const { game, attacker, home, target } = setup();
        placeFinished(target, BuildingType.TOWNHALL, 12, 12);
        fireArchimortar(game, attacker, home);
        expect(target.ownerId).toBeNull();
        expect(attacker.frags).toBe(1);
    });

    it("runs from the tick for a finished Archimortar", () => {
        const { game, home, target } = setup();
        placeFinished(home, BuildingType.ARCHIMORTAR, 20, 20);
        placeFinished(target, BuildingType.WEAVER, 12, 12);
        target.placedBuildings[0]!.life = 100;
        tick(game);
        expect(target.placedBuildings[0]!.life).toBe(70);
    });
});

describe("players", () => {
    it("die when they have no island and no unit left", () => {
        const { game, defender, target } = setup();
        target.ownerId = null;
        updatePlayerStatuses(game);
        expect(defender.status).toBe(PlayerStatus.DEAD);
    });

    it("live on while a unit of theirs flies", () => {
        const { game, attacker, home } = setup();
        const [a] = station(home, 0, units(game, ShipType.APICOPTER, 1));
        startTravel(game, 0, home.id, [a!.id], 1, { oneShot: true, autoColonize: false, priorities: [] });
        home.ownerId = null;
        updatePlayerStatuses(game);
        expect(attacker.status).toBe(PlayerStatus.ALIVE);
    });
});

describe("the death of a player", () => {
    const TO_TOWNHALL = { ...ORDERS, priorities: [BuildingCategory.MAIN] };

    /** The defender's townhall on island 1, and a colony on island 2 with a Canon, a Flower, a Sprayer and inhabitants */
    function empire() {
        const s = setup(0);
        placeFinished(s.target, BuildingType.TOWNHALL, 12, 12);
        const colony = s.game.islands[2]!;
        attachIslandToPlayer(s.game, s.defender.id, colony.id);
        colony.population = 3;
        placeFinished(colony, BuildingType.CANON, 12, 12);
        placeFinished(colony, BuildingType.FLOWERS, 14, 14);
        placeFinished(colony, BuildingType.SPRAYER, 16, 16);
        s.defender.technologies.push(Technology.STAKES);
        return { ...s, colony };
    }

    function destroyTownhall(game: Game, target: Island) {
        resolveFight(game, 0, target, units(game, ShipType.DRAKKAR, 3), TO_TOWNHALL);
    }

    it("comes with the townhall, and ends a game of two while a colony still stands", () => {
        const { game, defender, target, colony } = empire();
        destroyTownhall(game, target);
        expect(defender.status).toBe(PlayerStatus.DEAD);
        tick(game);
        expect(game.status).toBe(GameStatus.END);
        expect(colony.ownerId).toBe(defender.id);
        expect(colony.placedBuildings).toHaveLength(3);
    });

    it("lets the game go on while two others are alive", () => {
        const { game, defender, target } = empire();
        const third = addPlayer(game, "Third", Race.RACE0);
        attachIslandToPlayer(game, third.id, 3);
        destroyTownhall(game, target);
        tick(game);
        expect(defender.status).toBe(PlayerStatus.DEAD);
        expect(game.status).toBe(GameStatus.PLAY);
    });

    it("comes from the Archimortar too", () => {
        const { game, attacker, defender, home, target, colony } = empire();
        colony.x = 5000;
        fireArchimortar(game, attacker, home);
        expect(target.ownerId).toBeNull();
        expect(defender.status).toBe(PlayerStatus.DEAD);
        expect(colony.ownerId).toBe(defender.id);
    });

    it("takes away the player's units, even a fleet that arrives in the same tick, and no one else's", () => {
        const { game, attacker, home, target, colony } = empire();
        const third = addPlayer(game, "Third", Race.RACE0);
        colony.x = 0;
        colony.y = 100;
        station(colony, third.id, units(game, ShipType.APICOPTER, 1));
        const mine = station(home, attacker.id, units(game, ShipType.DRAKKAR, 3));
        const theirs = station(colony, 1, units(game, ShipType.DRAKKAR, 2));
        const options = { oneShot: true, autoColonize: false, priorities: [BuildingCategory.MAIN] };
        const first = startTravel(
            game,
            0,
            home.id,
            mine.map((u) => u.id),
            target.id,
            options,
        );
        const second = startTravel(game, 1, colony.id, [theirs[0]!.id], home.id, options);
        first.endTick = second.endTick = game.currentTime;
        updateTravels(game);
        expect(target.ownerId).toBeNull();
        expect(game.travels).toEqual([]);
        expect(colony.fleets.map((f) => f.ownerId)).toEqual([third.id]);
        expect(home.news).toEqual([]);
    });

    it("leaves phantom islands, which do not defend themselves and can be razed then taken", () => {
        const { game, target, colony } = empire();
        destroyTownhall(game, target);
        const fleet = units(game, ShipType.DRAKKAR, 3);
        const before = fleet.map((u) => u.life);
        for (let i = 0; i < 50 && colony.ownerId === 1; i++) resolveFight(game, 0, colony, fleet, ORDERS);
        expect(colony.ownerId).toBeNull();
        expect(fleet.map((u) => u.life)).toEqual(before);
        expect(fleet.every((u) => u.status.length === 0)).toBe(true);

        resolveFight(game, 0, colony, units(game, ShipType.BALLOON, 1), {
            ...ORDERS,
            autoColonize: true,
        });
        expect(colony.ownerId).toBe(0);
    });

    it("spares the islands of a player who gave up, which fight on until their townhall falls", () => {
        const { game, defender, target, colony } = empire();
        defender.status = PlayerStatus.ABANDON;
        const [first] = units(game, ShipType.DRAKKAR, 1);
        resolveFight(game, 0, colony, [first!], ORDERS);
        expect(first!.life).toBeLessThan(60);

        destroyTownhall(game, target);
        expect(defender.status).toBe(PlayerStatus.ABANDON);
        const [second] = units(game, ShipType.DRAKKAR, 1);
        resolveFight(game, 0, colony, [second!], ORDERS);
        expect(second!.life).toBe(60);
    });
});

describe("capacities", () => {
    it("reads the capacities of each ship", () => {
        const { game, attacker } = setup();
        attacker.technologies.push(Technology.LENS, Technology.PARACHUTE);
        const fighter = (type: ShipType) => createFighter(attacker, units(game, type, 1)[0]!, true);
        expect(fighter(ShipType.GHOST)).toMatchObject({ hasInitiative: true, hasStealth: true });
        expect(fighter(ShipType.ATLAS)).toMatchObject({ multi: 10 });
        expect(fighter(ShipType.BOMBER)).toMatchObject({ bomb: 40 });
        expect(fighter(ShipType.CONDOR)).toMatchObject({ raid: 20 });
        expect(fighter(ShipType.MIRE)).toMatchObject({ hasRepartition: true });
        expect(fighter(ShipType.APICOPTER)).toMatchObject({ hasColonization: true });
        expect(fighter(ShipType.BALLOON)).toMatchObject({ hasColonization: true, multi: 1, bomb: 0 });
    });

    it("sends the damage left over after a kill to a new target with Repartition", () => {
        const { game, attacker, target } = setup(0);
        attacker.technologies.push(Technology.LENS);
        // A Mire with LENS does 50: enough for two Apicopters of 20
        station(target, 1, units(game, ShipType.APICOPTER, 2));
        resolveFight(game, 0, target, units(game, ShipType.MIRE, 1, 90), ORDERS);
        expect(fleetOf(target, 1)).toBeUndefined();
    });

    it("attacks several times with Multi", () => {
        const { game, target } = setup(0);
        const [drakkar] = station(target, 1, units(game, ShipType.DRAKKAR, 1));
        resolveFight(game, 0, target, units(game, ShipType.ATLAS, 1, 150), ORDERS);
        // ten attacks of 10 − 1
        expect(drakkar!.life).toBe(0);
    });
});

describe("armour of buildings", () => {
    it("adds ETHERAL_GATE to every building and GRANIT_SKIN to Golems", () => {
        const { defender } = setup();
        const def = { ...getBuildingDef(BuildingType.WEAVER)!, armor: 2 };
        expect(buildingArmor(def, defender)).toBe(2);
        defender.technologies.push(Technology.ETHERAL_GATE, Technology.GRANIT_SKIN);
        expect(buildingArmor(def, defender)).toBe(3);
        expect(buildingArmor({ ...def, type: BuildingType.GOLEM }, defender)).toBe(6);
        expect(buildingArmor(def, undefined)).toBe(2);
    });
});

describe("sieges and the Archimortar, more", () => {
    it("lifts a siege when nobody else holds the island", () => {
        const { game, target } = setup();
        target.ownerId = null;
        const siege = { oneShot: false, autoColonize: false, priorities: [] };
        target.fleets.push({ ownerId: 0, units: units(game, ShipType.DRAKKAR, 1), siege });
        updateSieges(game);
        expect(fleetOf(target, 0)?.siege).toBeUndefined();
    });

    it("razes an island left with no townhall and nobody", () => {
        const { game, attacker, home, target } = setup(0);
        placeFinished(target, BuildingType.WEAVER, 12, 12);
        fireArchimortar(game, attacker, home);
        expect(target.ownerId).toBeNull();
        expect(game.events).toContainEqual(expect.objectContaining({ kind: GameEventKind.ISLE_RAZED }));
    });
});
