/**
 * A fight on an island: an attacking player's units against everyone else's units, the
 * island's buildings and its inhabitants. Port of archive/web/src/fight/Resolver.hx.
 * Every random draw goes through the game's generator, so a fight can be replayed.
 */
import type { PRNG } from "seedrandom";
import {
    BuildingType,
    GameEventKind,
    getBuildingDef,
    IslandNewsKind,
    ShipStatus,
    ShipType,
    Technology,
    type BuildingCategory,
    type FightActor,
    type FleetAttribute,
    type PlacedBuilding,
} from "@skywar/common";
import { addGameEvent, getPlayer, newBuildingId, newFightId, ownerOf, withRng } from "../../game.ts";
import { addNews } from "../../island.ts";
import { getLogger } from "../../log.ts";
import { randInt } from "../../random.ts";
import type { BuildingProduction, Game, Island, Player, Unit } from "../../state.ts";
import { addRuin } from "../buildings.ts";
import { isPhantom, killPlayer } from "../death.ts";
import { islandCombatStats } from "../economy.ts";
import { colonize } from "../fleet.ts";
import { unitDef } from "../units.ts";
import { rememberIsland } from "../vision.ts";
import { buildingArmor, createFighter, type Fighter } from "./fighter.ts";
import {
    buildingActor,
    createFightLog,
    endStep,
    endVolley,
    finishLog,
    logAssault,
    logBuildingDestroyed,
    logUnitDestroyed,
    POPULATION_ACTOR,
    STAKES_ACTOR,
    unitActor,
    type FightLog,
} from "./log.ts";
import { isNeutralized, isTownhall, razeIsland } from "./raze.ts";
import { createTargetTable, halvePriorities, POPULATION, randomTarget, removeTarget, type Target } from "./targets.ts";

const logger = getLogger("combat");

/** Share of a destroyed building's cost given to the attacker by PILLAGE (archive/com/GamePlay.hx PILLAGE_RATE) */
export const PILLAGE_RATE = 0.25;
/** Share of a lost unit's ether given back by GRAVEYARD (archive/com/GamePlay.hx GRAVEYARD_ETHER_RATE) */
export const GRAVEYARD_ETHER_RATE = 0.2;
/** Damage done to every attacker by STAKES (archive/com/GamePlay.hx STAKES_DAMAGES) */
export const STAKES_DAMAGE = 5;
/** Extra tower power of Dojos with MARTIAL_ART (archive/com/GamePlay.hx MARTIAL_ART_BONUS) */
export const MARTIAL_ART_TOWER_BONUS = 3;
/** Extra tower power of Golems with ETHERAL_FIST (archive/com/GamePlay.hx ETHERAL_FIST_BONUS) */
export const ETHERAL_FIST_TOWER_BONUS = 10;
/** Extra power of Golems per Cauldron on the island (archive/com/Race1.hx Cauldron.GOLEM_POWER_BONUS) */
export const CAULDRON_GOLEM_BONUS = 15;
/** Shots and damage of each Field with MISSILE_STRAWMAN (Resolver.fieldsAttack) */
export const STRAWMAN_SHOTS = 2;
export const STRAWMAN_DAMAGE = 10;
/** Target percent added by BOMBING_TACTIC (inferred: docs/ROADMAP.md, Combat) */
export const BOMBING_TACTIC_PERCENT = 60;

export interface FightOrders {
    /** Building categories to hit first, in order */
    priorities: readonly BuildingCategory[];
    /** A colonist lands if the attacker wins a free island */
    autoColonize: boolean;
    attributes: readonly FleetAttribute[];
}

export interface FightResult {
    /** Nobody owns or defends the island any more */
    victory: boolean;
    /** The attacker took the island (INVASION or auto-colonise) */
    colonized: boolean;
    /** The arriving units still alive and not landed */
    survivors: Unit[];
    /** The id of the kept history, if any */
    fightId: number | null;
}

/**
 * @returns the percents of the attacker's target priorities, highest first (inferred: `_tprio`
 * is not set anywhere in the archive; BOMBING_TACTIC gives one)
 */
export function targetPercents(player: Player): number[] {
    return player.technologies.includes(Technology.BOMBING_TACTIC) ? [BOMBING_TACTIC_PERCENT] : [];
}

/** A fight in progress */
interface Fight {
    game: Game;
    island: Island;
    rng: PRNG;
    attacker: Player;
    /** The island's owner, or the first player defending a free island */
    defender: Player | undefined;
    /** The island of a dead player: it no longer defends itself */
    isPhantom: boolean;
    attackers: Fighter[];
    defenders: Fighter[];
    /** Finished buildings and buildings under construction */
    buildings: PlacedBuilding[];
    /** Buildings that shoot: finished, with power */
    towers: PlacedBuilding[];
    cauldrons: number;
    targets: ReturnType<typeof createTargetTable>;
    attack: number;
    defense: number;
    /** Damage to the inhabitants not yet worth one inhabitant */
    populationDamage: number;
    populationLost: number;
    attackerPack: Target | null;
    defenderPack: Target | null;
    /** Where the townhall stood, once destroyed */
    townhall: { x: number; y: number } | null;
    log: FightLog;
}

const SHIP_ORDER: readonly ShipType[] = Object.values(ShipType);

/** Attack order: by type, then by owner, both reversed as in Resolver.sortUnits */
function sortFighters(list: Fighter[]): Fighter[] {
    return list.sort(
        (a, b) => SHIP_ORDER.indexOf(b.unit.type) - SHIP_ORDER.indexOf(a.unit.type) || b.ownerId - a.ownerId,
    );
}

function pick<T>(rng: PRNG, list: readonly T[]): T | undefined {
    return list.length === 0 ? undefined : list[randInt(rng, 0, list.length - 1)];
}

function requirePlayer(game: Game, id: number): Player {
    const player = getPlayer(game, id);
    if (!player) throw new Error(`player ${id.toString()} does not exist`);
    return player;
}

function startFight(
    game: Game,
    rng: PRNG,
    attacker: Player,
    island: Island,
    arriving: readonly Unit[],
    orders: FightOrders,
): Fight {
    const attackers = arriving.map((unit) => createFighter(attacker, unit, true, orders.attributes));
    // archive/web/src/fight/Resolver.hx initAttack: GOLEMISSARY doubles the damage of a lone golem
    const lone = attackers.length === 1 ? attackers[0] : undefined;
    if (
        lone &&
        attacker.technologies.includes(Technology.GOLEMISSARY) &&
        (lone.unit.type === ShipType.HOPLITE || lone.unit.type === ShipType.GOLIATH)
    ) {
        lone.damageFactor = 2;
    }

    // initDefense: the attacker's units already there join the attack. Each defending unit
    // uses its own owner's technologies (the original used the first defender's).
    let defender = ownerOf(game, island);
    const defenders: Fighter[] = [];
    for (const fleet of island.fleets) {
        const owner = requirePlayer(game, fleet.ownerId);
        for (const unit of fleet.units) {
            if (owner.id === attacker.id) {
                attackers.push(createFighter(owner, unit, true));
            } else {
                defender ??= owner;
                defenders.push(createFighter(owner, unit, false));
            }
        }
    }

    // initBuildings: buildings under construction can be hit as soon as they have started
    const buildings = island.placedBuildings.filter((b) => b.progress > 0);
    const finished = buildings.filter((b) => b.progress >= 1);
    const towers = finished.filter((b) => (getBuildingDef(b.type)?.power ?? 0) > 0);
    const cauldrons = finished.filter((b) => b.type === BuildingType.CAULDRON).length;
    const percents = targetPercents(attacker);
    for (const fighter of attackers) {
        if (fighter.fleetTarget > 0 && !percents.includes(fighter.fleetTarget)) percents.push(fighter.fleetTarget);
    }
    percents.sort((a, b) => b - a);

    const { attack, defense } = islandCombatStats(ownerOf(game, island), island);
    return {
        game,
        island,
        rng,
        attacker,
        defender,
        isPhantom: isPhantom(game, island),
        attackers,
        defenders,
        buildings,
        towers,
        cauldrons,
        targets: createTargetTable(buildings, orders.priorities, percents, island.population),
        attack,
        defense,
        populationDamage: 0,
        populationLost: 0,
        attackerPack: null,
        defenderPack: null,
        townhall: null,
        log: createFightLog(attacker.id, defender?.id ?? null),
    };
}

/** Special effects before the fight (Resolver.new) */
function beforeFight(fight: Fight) {
    const { attackers, defenders } = fight;
    // giantTurtleGivesPack
    for (const side of [attackers, defenders]) {
        if (side.some((f) => f.unit.type === ShipType.GIANT_TURTLE)) for (const f of side) f.hasPack = true;
    }
    // scoutDisableInit
    const attackersScout = attackers.some((f) => f.unit.life > 0 && f.hasScout);
    const defendersScout = defenders.some((f) => f.unit.life > 0 && f.hasScout);
    if (attackersScout) for (const f of defenders) f.hasInitiative = false;
    if (defendersScout) for (const f of attackers) f.hasInitiative = false;
    // sprayersCancelsStealth, sprayersAlterPriorities
    const hasSprayer = fight.buildings.some((b) => b.life > 0 && b.progress >= 1 && b.type === BuildingType.SPRAYER);
    if (hasSprayer && !fight.isPhantom) {
        for (const f of attackers) f.hasStealth = false;
        halvePriorities(fight.targets);
    }
}

function isAlive(target: Target, island: Island): boolean {
    switch (target.kind) {
        case "unit":
            return target.fighter.unit.life > 0;
        case "building":
            return target.building.life > 0;
        case "population":
            return island.population > 0;
    }
}

/** Resolver.getPackTarget: the side's target, while it lives */
function packTarget(fight: Fight, fighter: Fighter): Target | null {
    if (!fighter.hasPack) return null;
    if (fight.attackerPack && !isAlive(fight.attackerPack, fight.island)) fight.attackerPack = null;
    if (fight.defenderPack && !isAlive(fight.defenderPack, fight.island)) fight.defenderPack = null;
    return fighter.isAttacker ? fight.attackerPack : fight.defenderPack;
}

function setPackTarget(fight: Fight, fighter: Fighter, target: Target): Target {
    if (!fighter.hasPack) return target;
    if (fighter.isAttacker) fight.attackerPack = target;
    else fight.defenderPack = target;
    return target;
}

function findBuildingTarget(fight: Fight, fighter: Fighter): Target | null {
    if (!fighter.isAttacker) return null;
    if (fight.buildings.length === 0 && fight.island.population <= 0) return null;
    return randomTarget(fight.targets, fight.rng);
}

/** Resolver.findTarget: a ship of the other side, else (for attackers) a building or the inhabitants */
function findTarget(fight: Fight, fighter: Fighter): Target | null {
    const pack = packTarget(fight, fighter);
    if (pack) return pack;
    const ships = fighter.isAttacker ? fight.defenders : fight.attackers;
    const ship = pick(fight.rng, ships);
    if (ship) return setPackTarget(fight, fighter, { kind: "unit", fighter: ship });
    return findBuildingTarget(fight, fighter);
}

/** Resolver.findTowerTarget: an attacker without Stealth */
function findTowerTarget(fight: Fight): Fighter | null {
    return (
        pick(
            fight.rng,
            fight.attackers.filter((f) => !f.hasStealth),
        ) ?? null
    );
}

function earn(game: Game, player: Player, material: number, ether: number) {
    player.material = Math.min(game.config.MAX_RESOURCE, player.material + material);
    player.ether = Math.min(game.config.MAX_RESOURCE, player.ether + ether);
}

/** Resolver.unitDestroyed */
function unitDestroyed(fight: Fight, fighter: Fighter) {
    const def = unitDef(fighter.unit);
    logUnitDestroyed(fight.log, fighter, fighter.unit.type);
    if (fighter.isAttacker) fight.attackers = fight.attackers.filter((f) => f !== fighter);
    else fight.defenders = fight.defenders.filter((f) => f !== fighter);
    const owner = requirePlayer(fight.game, fighter.ownerId);
    if (owner.technologies.includes(Technology.GRAVEYARD)) {
        earn(fight.game, owner, 0, Math.round(def.cost.ether * GRAVEYARD_ETHER_RATE));
    }
}

function productionAt(island: Island, building: PlacedBuilding): BuildingProduction | undefined {
    for (const p of island.yard) {
        if (p.kind === "building" && p.started && p.x === building.x && p.y === building.y) return p;
    }
    return undefined;
}

/** Resolver.buildingDestroyed */
function buildingDestroyed(fight: Fight, target: Target, building: PlacedBuilding) {
    const { island } = fight;
    logBuildingDestroyed(fight.log, building, building.type);
    if (isTownhall(building.type)) fight.townhall = { x: building.x, y: building.y };
    const production = productionAt(island, building);
    if (production) island.yard = island.yard.filter((p) => p !== production);
    island.placedBuildings = island.placedBuildings.filter((b) => b !== building);
    fight.buildings = fight.buildings.filter((b) => b !== building);
    addRuin(island, building);
    removeTarget(fight.targets, target);
    const def = getBuildingDef(building.type);
    if (def && fight.attacker.technologies.includes(Technology.PILLAGE)) {
        earn(
            fight.game,
            fight.attacker,
            Math.round(def.cost.material * PILLAGE_RATE),
            Math.round(def.cost.ether * PILLAGE_RATE),
        );
    }
}

/**
 * One attack of a unit (Resolver.unitAttack)
 * @param given damage left over from a kill (Repartition), instead of the unit's own
 * @returns the damage left over after killing the target
 */
function unitAttack(fight: Fight, fighter: Fighter, target: Target | null, bombing = false, given?: number): number {
    if (!target) return 0;
    const { island, log } = fight;
    switch (target.kind) {
        case "unit": {
            const ship = target.fighter;
            const damage = Math.round(
                Math.max(0, (given ?? fighter.stats.power + fighter.raid) - ship.stats.armor) * fighter.damageFactor,
            );
            const real = Math.min(ship.unit.life, damage);
            ship.unit.life -= real;
            logAssault(log, unitActor(fighter), unitActor(ship), damage);
            if (real > 0) {
                if (fighter.isAttacker) log.summary.attackerDamage += real;
                else log.summary.defenderDamage += real;
            }
            if (ship.unit.life <= 0) unitDestroyed(fight, ship);
            else if (fighter.hasCorrosive && !ship.unit.status.includes(ShipStatus.POISON)) {
                ship.unit.status.push(ShipStatus.POISON);
            }
            return Math.max(0, damage - real);
        }
        case "building": {
            const { building } = target;
            const def = getBuildingDef(building.type);
            if (!def || !fight.buildings.includes(building)) return 0;
            const base = given ?? (bombing ? fighter.bomb : fighter.stats.power);
            const damage = Math.round((base - buildingArmor(def, ownerOf(fight.game, island))) * fighter.damageFactor);
            const real = Math.min(building.life, damage);
            logAssault(log, unitActor(fighter), buildingActor(building), damage);
            // A building that has no life yet, just started, falls at the first hit (the original never removed it)
            if (real > 0 || (building.life <= 0 && damage > 0)) {
                building.life -= Math.max(0, real);
                const production = productionAt(island, building);
                if (production) {
                    log.summary.yardDamage += real;
                    production.damage = (production.damage ?? 0) + real;
                } else {
                    log.summary.buildingDamage += real;
                }
                if (building.life <= 0) buildingDestroyed(fight, target, building);
            }
            return Math.max(0, damage - Math.max(0, real));
        }
        case "population": {
            const base = given ?? (bombing ? fighter.bomb : fighter.stats.power);
            const damage = Math.round(base * fighter.damageFactor);
            logAssault(log, unitActor(fighter), POPULATION_ACTOR, damage);
            log.summary.populationDamage += damage;
            fight.populationDamage += damage;
            const perInhabitant = 10 * fight.defense;
            const killed = Math.floor(fight.populationDamage / perInhabitant);
            if (killed > 0) {
                fight.populationLost += killed;
                fight.populationDamage -= killed * perInhabitant;
                if (fight.populationLost >= island.population) removeTarget(fight.targets, POPULATION);
            }
            return 0;
        }
    }
}

/** Every attack of the unit, and of what is left over with Repartition */
function attackWith(fight: Fight, fighter: Fighter, find: () => Target | null, bombing = false) {
    let left = unitAttack(fight, fighter, find(), bombing);
    while (fighter.hasRepartition && left > 0) left = unitAttack(fight, fighter, find(), bombing, left);
}

/**
 * Resolver.unitsAttack: volleys grouped by owner and type. As in the original, a unit
 * killed during the phase still attacks: dead units leave the lists between phases.
 */
function unitsAttack(fight: Fight, list: readonly Fighter[]) {
    let current: Fighter | undefined;
    for (const fighter of list) {
        if (current && (current.ownerId !== fighter.ownerId || current.unit.type !== fighter.unit.type)) {
            endVolley(fight.log);
        }
        current = fighter;
        if (fighter.stats.power + fighter.raid <= 0) continue;
        for (let i = 0; i < fighter.multi; i++) {
            attackWith(fight, fighter, () => findTarget(fight, fighter));
        }
    }
    endVolley(fight.log);
}

/** A shot at an attacker by a tower, a Field or an inhabitant */
function shoot(fight: Fight, source: FightActor, power: number) {
    const target = findTowerTarget(fight);
    if (!target) return;
    const damage = Math.max(0, power - target.stats.armor);
    const real = Math.min(target.unit.life, damage);
    logAssault(fight.log, source, unitActor(target), damage);
    fight.log.summary.towerDamage += real;
    target.unit.life -= real;
    if (target.unit.life <= 0) unitDestroyed(fight, target);
}

/** Resolver.towerAttack */
function towerPower(fight: Fight, tower: PlacedBuilding): number {
    const technologies = fight.defender?.technologies ?? [];
    let bonus = 0;
    if (tower.type === BuildingType.DOJO && technologies.includes(Technology.MARTIAL_ART)) {
        bonus = MARTIAL_ART_TOWER_BONUS;
    } else if (tower.type === BuildingType.GOLEM && technologies.includes(Technology.ETHERAL_FIST)) {
        bonus = ETHERAL_FIST_TOWER_BONUS;
    }
    if (tower.type === BuildingType.GOLEM) bonus += fight.cauldrons * CAULDRON_GOLEM_BONUS;
    return bonus + (getBuildingDef(tower.type)?.power ?? 0);
}

/** The island shoots back: towers, Fields with MISSILE_STRAWMAN, then each inhabitant */
function islandAttack(fight: Fight) {
    const { island } = fight;
    if (island.ownerId === null || fight.isPhantom) return;
    for (const tower of fight.towers) shoot(fight, buildingActor(tower), towerPower(fight, tower));
    if (fight.defender?.technologies.includes(Technology.MISSILE_STRAWMAN)) {
        const fields = fight.buildings.filter((b) => b.life > 0 && b.type === BuildingType.FIELD && b.progress >= 1);
        for (const field of fields) {
            for (let i = 0; i < STRAWMAN_SHOTS; i++) shoot(fight, buildingActor(field), STRAWMAN_DAMAGE);
        }
    }
    // planetAttack, once per inhabitant
    for (let i = 0; i < island.population; i++) {
        const target = findTowerTarget(fight);
        if (!target) break;
        const damage = Math.max(0, fight.attack - target.stats.armor);
        const real = Math.min(target.unit.life, damage);
        logAssault(fight.log, POPULATION_ACTOR, unitActor(target), damage);
        fight.log.summary.towerDamage += real;
        target.unit.life -= real;
        if (target.unit.life <= 0) unitDestroyed(fight, target);
    }
}

/** Resolver.stakesInflictDamages */
function stakes(fight: Fight) {
    if (fight.island.ownerId === null || fight.isPhantom) return;
    if (!fight.defender?.technologies.includes(Technology.STAKES)) return;
    for (const fighter of [...fight.attackers]) {
        if (fighter.unit.life <= 0) continue;
        const damage = Math.max(0, STAKES_DAMAGE - fighter.stats.armor);
        const real = Math.min(fighter.unit.life, damage);
        fight.log.stakes.push({ source: STAKES_ACTOR, target: unitActor(fighter), damage });
        fight.log.summary.towerDamage += real;
        fighter.unit.life -= real;
        if (fighter.unit.life <= 0) unitDestroyed(fight, fighter);
    }
}

/** Resolver.flowersGivesParasite: each Flower gives Parasite to an attacker, not with VARNISH */
function flowers(fight: Fight) {
    if (fight.isPhantom || fight.attacker.technologies.includes(Technology.VARNISH)) return;
    const flowerBuildings = fight.buildings.filter(
        (b) => b.life > 0 && b.progress >= 1 && b.type === BuildingType.FLOWERS,
    );
    const targets = [...fight.attackers];
    while (flowerBuildings.length > 0 && targets.length > 0) {
        const [target] = targets.splice(randInt(fight.rng, 0, targets.length - 1), 1);
        if (!target || target.unit.status.includes(ShipStatus.PARASITE) || target.unit.life <= 0) continue;
        const flower = flowerBuildings.pop();
        if (!flower) break;
        fight.log.flowers.push({ source: buildingActor(flower), target: unitActor(target), damage: 0 });
        target.unit.status.push(ShipStatus.PARASITE);
    }
}

/** Resolver.clearDeaths: inhabitants killed during the phase die now */
function clearDeaths(fight: Fight, phases: Fighter[][]) {
    endStep(fight.log);
    for (const list of phases) {
        const alive = list.filter((f) => f.unit.life > 0);
        list.splice(0, list.length, ...alive);
    }
    fight.towers = fight.towers.filter((t) => t.life > 0);
    if (fight.populationLost <= 0) return;
    const { island } = fight;
    const lost = Math.min(island.population, fight.populationLost);
    island.population -= lost;
    island.lastPopulationGainTick = fight.game.currentTime;
    fight.log.summary.populationLosses += lost;
    if (island.population <= 0) {
        removeTarget(fight.targets, POPULATION);
        fight.log.kills.push(POPULATION_ACTOR);
    }
    fight.populationLost = 0;
}

function hasDefenders(fight: Fight): boolean {
    return fight.defenders.length > 0 && fight.townhall === null;
}

/** Resolver.doInvasion: the attacker takes the island with a Fort where the townhall stood */
function invade(fight: Fight, townhall: { x: number; y: number }) {
    const { game, island, attacker } = fight;
    const fort = getBuildingDef(BuildingType.FORT);
    island.ownerId = attacker.id;
    island.population = 1;
    island.lastPopulationGainTick = game.currentTime;
    if (fort) {
        island.placedBuildings.push({
            type: BuildingType.FORT,
            size: fort.size,
            x: townhall.x,
            y: townhall.y,
            id: newBuildingId(game),
            life: fort.life,
            maxLife: fort.life,
            progress: 1,
        });
    }
    addNews(island, { tick: game.currentTime, kind: IslandNewsKind.COLONIZE, playerId: attacker.id });
    addGameEvent(game, {
        tick: game.currentTime,
        kind: GameEventKind.ISLE_WON,
        playerId: attacker.id,
        islandId: island.id,
    });
}

/** Take the dead units off the island */
function removeDeadUnits(island: Island) {
    for (const fleet of island.fleets) fleet.units = fleet.units.filter((u) => u.life > 0);
    island.fleets = island.fleets.filter((f) => f.units.length > 0);
}

function keepRecord(fight: Fight, snapshot: ReturnType<typeof snapshotOf>): number | null {
    const { game, island, attacker, defender, log } = fight;
    if (!defender || defender.id === attacker.id) return null;
    const id = newFightId(game);
    game.outbox.fights.push({
        id,
        tick: game.currentTime,
        islandId: island.id,
        attackerId: attacker.id,
        defenderId: defender.id,
        ...snapshot,
        history: log.history,
    });
    return id;
}

/** The units and buildings as they were when the fight started (Logger.init) */
function snapshotOf(fight: Fight) {
    return {
        buildings: fight.buildings.map((b) => ({
            id: b.id,
            type: b.type,
            x: b.x,
            y: b.y,
            life: b.life,
            maxLife: b.maxLife,
            progress: b.progress,
        })),
        units: [...fight.defenders, ...fight.attackers].map((f) => ({
            id: f.unit.id,
            type: f.unit.type,
            ownerId: f.ownerId,
            life: f.unit.life,
            maxLife: f.stats.maxLife,
            isAttacker: f.isAttacker,
        })),
    };
}

/**
 * Fight on an island (Resolver.resolve). The attacker's units already on the island join the
 * arriving ones. Dead units leave the island; the caller decides where the survivors go.
 */
export function resolveFight(
    game: Game,
    attackerId: number,
    island: Island,
    arriving: readonly Unit[],
    orders: FightOrders,
): FightResult {
    const attacker = requirePlayer(game, attackerId);
    return withRng(game, (rng) => {
        const fight = startFight(game, rng, attacker, island, arriving, orders);
        const snapshot = snapshotOf(fight);
        const isFight = attacker.id !== fight.defender?.id;
        const newsRequired = island.ownerId !== null || fight.defenders.length > 0;
        if (isFight) beforeFight(fight);

        const withInitiative: Fighter[] = [];
        const others: Fighter[] = [];
        for (const f of [...fight.attackers, ...fight.defenders]) (f.hasInitiative ? withInitiative : others).push(f);
        sortFighters(withInitiative);
        sortFighters(others);

        unitsAttack(fight, withInitiative);
        clearDeaths(fight, [withInitiative, others]);
        unitsAttack(fight, others);
        islandAttack(fight);
        clearDeaths(fight, [withInitiative, others]);

        // special effects after the fight, then the bombs
        stakes(fight);
        flowers(fight);
        for (const fighter of [...fight.attackers]) {
            if (fighter.unit.life <= 0 || fighter.bomb <= 0) continue;
            attackWith(fight, fighter, () => findBuildingTarget(fight, fighter), true);
        }
        clearDeaths(fight, [withInitiative, others]);

        const victimId = island.ownerId;
        if (fight.townhall && victimId !== null) {
            addGameEvent(game, { tick: game.currentTime, kind: GameEventKind.FRAG, playerId: attacker.id, victimId });
            razeIsland(game, island, attacker.id);
            killPlayer(game, requirePlayer(game, victimId));
            attacker.frags++;
        }
        if (island.ownerId !== null && isNeutralized(island)) {
            addGameEvent(game, {
                tick: game.currentTime,
                kind: GameEventKind.ISLE_RAZED,
                playerId: attacker.id,
                victimId: island.ownerId,
            });
            razeIsland(game, island, attacker.id);
        }
        let colonized = false;
        if (fight.townhall && attacker.technologies.includes(Technology.INVASION)) {
            invade(fight, fight.townhall);
            colonized = true;
        }
        const victory = island.ownerId === null && !hasDefenders(fight);
        removeDeadUnits(island);
        let survivors = arriving.filter((u) => u.life > 0);

        // Resolver.doColonization
        if (orders.autoColonize && island.ownerId === null && !hasDefenders(fight)) {
            const colonist = fight.attackers.find((f) => f.unit.life > 0 && f.hasColonization);
            if (colonist) {
                survivors = survivors.filter((u) => u !== colonist.unit);
                colonize(game, attacker, island, [colonist.unit]);
                colonized = true;
            }
        }

        // both players see the island as the fight left it, even once they are gone (inferred)
        for (const player of [attacker, victimId === null ? undefined : getPlayer(game, victimId)]) {
            if (player && island.ownerId !== player.id) rememberIsland(game, player, island);
        }

        finishLog(fight.log);
        const fightId = keepRecord(fight, snapshot);
        fight.log.summary.fightId = fightId;
        if (newsRequired) {
            addNews(island, { tick: game.currentTime, kind: IslandNewsKind.ATTACK, attack: fight.log.summary });
        }
        logger.debug(
            "island %d: player %d attacks, victory %s, %d survivor(s)",
            island.id,
            attacker.id,
            String(victory),
            survivors.length,
        );
        return { victory, colonized, survivors, fightId };
    });
}
