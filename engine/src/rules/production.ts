import {
    BuildingType,
    buildingFootprint,
    isBuildingType,
    isShipType,
    IslandNewsKind,
    MAX_YARD,
    Race,
    SHIPS,
    BUILDINGS,
    getBuildingDef,
    getShipDef,
    effectiveShipStats,
    type BuildingDef,
    type ConstructionOrder,
    type Cost,
    type Lack,
    type ShipDef,
    ShipType,
    Technology,
} from "@skywar/common";
import { getIsland, getPlayer, newBuildingId, newProductionId, newUnitId, ownerOf } from "../game.ts";
import { addNews, addUnits, hasBuilding, hasOrPlansBuilding } from "../island.ts";
import { getLogger } from "../log.ts";
import { addPower, canAfford, pay, refund } from "../player.ts";
import type { Game, GameConfig, Island, Player, Production, Unit } from "../state.ts";
import { NEVER, populationBuildBonus } from "./economy.ts";
import { GameRuleError } from "./errors.ts";
import { brokenUniqueness, checkBuildingPlacement } from "./placement.ts";
import { isTechnologyActive } from "./research.ts";
import { hasRoomForShip } from "./units.ts";

const logger = getLogger("production");

/** Ship build time multiplier per finished Factory (`Factory.SHIP_PRODUCTION_FACTOR`) */
export const FACTORY_SHIP_FACTOR = 0.9;
/** Build time factors of technologies (archive/com/Race0.hx, archive/com/ShipLogic.hx getIsleBuildTime) */
export const VRILLE_FACTOR = 0.5;
export const MARTIAL_LAW_FACTOR = 1.25;
export const SEWING_MACHINE_FACTOR = 0.7;
const SEWING_MACHINE_SHIPS: readonly ShipType[] = [
    ShipType.BALLOON,
    ShipType.BOMBER,
    ShipType.MIRE,
    ShipType.ATLAS,
    ShipType.DRAKKAR,
];

/** Most items of a yard that may be started at once (archive/web/src/Yard.hx swapProduction) */
export const MAX_STARTED_PRODUCTIONS = 3;

export function requirementsMet(island: Island, def: BuildingDef | ShipDef): boolean {
    return def.buildingRequirements.every((req) => hasBuilding(island, req));
}

export function technologiesMet(player: Player, def: BuildingDef | ShipDef): boolean {
    return def.technologyRequirements.every((tech) => player.technologies.includes(tech));
}

/**
 * What a construction lacks to start on the island now (archive/com/BuildingLogic.hx and ShipLogic.hx canBuild).
 * The head of the yard waits until this is empty. The population of a ship is only checked when it is finished.
 */
export function startLacks(game: Game, player: Player, island: Island, def: BuildingDef | ShipDef): Lack[] {
    return [
        ...def.buildingRequirements
            .filter((req) => !hasBuilding(island, req))
            .map((building): Lack => ({ kind: "building", building })),
        ...def.technologyRequirements
            .filter((tech) => !player.technologies.includes(tech))
            .map((technology): Lack => ({ kind: "technology", technology })),
        ...missingResources(player, def.cost),
        ...(isShipType(def.type)
            ? lackIf(!hasRoomForShip(game, player, def.type), { kind: "unitLimit" })
            : // strict, as in BuildingLogic.canBuild: the island needs at least one inhabitant
              lackIf(island.population <= def.cost.population, { kind: "population" })),
    ];
}

/**
 * @returns whether a lack refuses the order. The others only make it wait in the yard: a required building may be
 * under construction or queued on the island, and resources, people and room for a ship come with time.
 */
function refusesOrder(island: Island, lack: Lack): boolean {
    return lack.kind === "technology" || (lack.kind === "building" && !hasOrPlansBuilding(island, lack.building));
}

/**
 * @returns the reason `count` of these constructions cannot be added to the yard, or null when they can
 */
function checkOrder(
    game: Game,
    player: Player,
    island: Island,
    def: BuildingDef | ShipDef,
    count: number,
): string | null {
    const refusal = startLacks(game, player, island, def).find((lack) => refusesOrder(island, lack));
    if (refusal) {
        return refusal.kind === "building" ? "Missing required buildings" : "Missing required technologies";
    }
    if (island.yard.length + count > MAX_YARD) return `The yard is full: at most ${MAX_YARD} constructions`;
    return null;
}

/**
 * Check every rule for ordering a building: its placement, and what it requires.
 * @returns null when allowed, otherwise the reason it is refused
 */
export function checkBuilding(
    game: Game,
    player: Player,
    island: Island,
    type: BuildingType,
    x: number,
    y: number,
): string | null {
    const def = getBuildingDef(type);
    if (!def) return `Unknown building type ${type}`;
    return checkBuildingPlacement(game, player, island, type, x, y) ?? checkOrder(game, player, island, def, 1);
}

/** @returns the definition of what the yard item builds */
function productionDef(production: Production): BuildingDef | ShipDef | undefined {
    return production.kind === "building" ? getBuildingDef(production.type) : getShipDef(production.type);
}

/**
 * @returns what the head of the yard waits for, empty when it is started or can start
 */
export function headWaits(game: Game, island: Island): Lack[] {
    const player = ownerOf(game, island);
    const head = island.yard[0];
    const def = head && productionDef(head);
    return !player || !def || head.started ? [] : startLacks(game, player, island, def);
}

/**
 * @returns whether a started production may go on: it pauses while a building or
 * technology it requires is missing (archive/web/src/Yard.hx canStillBuildCurrentProduction)
 */
export function canStillBuild(player: Player, island: Island, production: Production): boolean {
    const def = productionDef(production);
    return def !== undefined && requirementsMet(island, def) && technologiesMet(player, def);
}

/**
 * @returns whether a started production is stopped: the island has nobody, or it lost a requirement
 */
export function isPaused(game: Game, island: Island, production: Production): boolean {
    if (!production.started) return false;
    const owner = ownerOf(game, island);
    return island.population === 0 || !owner || !canStillBuild(owner, island, production);
}

/**
 * @returns the build time of a building on an island, in ticks, before the population bonus
 */
export function buildingBuildTime(
    config: GameConfig,
    island: Island,
    def: BuildingDef,
    technologies: readonly Technology[] = [],
): number {
    const baseTime = def.baseBuildTime * config.TIME_FACTOR * config.BUILDING_BTIME_RATIO;
    let bonus = 1.0;
    // archive/com/Race0.hx Race0Building.getIsleBuildTime
    if (def.race === Race.RACE0) {
        if (def.type === BuildingType.QUARRY && technologies.includes(Technology.VRILLE)) bonus *= VRILLE_FACTOR;
        if (hasBuilding(island, BuildingType.ARCHITECT)) bonus *= 0.7;
        if (technologies.includes(Technology.MARTIAL_LAW)) bonus *= MARTIAL_LAW_FACTOR;
    }
    return Math.max(1, Math.floor(baseTime * bonus));
}

/**
 * @returns the build time of a ship on an island, in ticks, before the population bonus
 */
export function shipBuildTime(
    config: GameConfig,
    island: Island,
    def: ShipDef,
    technologies: readonly Technology[] = [],
): number {
    const baseTime = def.baseBuildTime * config.TIME_FACTOR * config.SHIP_BTIME_RATIO;
    let bonus = 1.0;
    // archive/com/ShipLogic.hx getIsleBuildTime
    if (SEWING_MACHINE_SHIPS.includes(def.type) && technologies.includes(Technology.SEWING_MACHINE)) {
        bonus *= SEWING_MACHINE_FACTOR;
    }
    if (def.race === Race.RACE0 && hasBuilding(island, BuildingType.ARCHITECT)) {
        bonus *= 0.8;
    }
    if (def.race === Race.RACE0) {
        const factories = island.placedBuildings.filter(
            (b) => b.type === BuildingType.FACTORY && b.progress >= 1,
        ).length;
        bonus *= Math.pow(FACTORY_SHIP_FACTOR, factories);
    }
    return Math.max(1, Math.floor(baseTime * bonus));
}

/**
 * @returns the current duration of a production on an island, in ticks (`Yard.getProductionDuration`):
 * NEVER while the island has nobody. It changes with the population and the buildings.
 */
export function productionDuration(game: Game, island: Island, production: Production): number {
    if (island.population === 0) return NEVER;
    const technologies = ownerOf(game, island)?.technologies ?? [];
    let islandTime: number;
    if (production.kind === "building") {
        const def = getBuildingDef(production.type);
        if (!def) return NEVER;
        islandTime = buildingBuildTime(game.config, island, def, technologies);
    } else {
        const def = getShipDef(production.type);
        if (!def) return NEVER;
        islandTime = shipBuildTime(game.config, island, def, technologies);
    }
    return Math.max(1, Math.round(populationBuildBonus(island.population) * islandTime));
}

/** @returns [lack] when `missing` is true, otherwise no lack */
function lackIf(missing: boolean, lack: Lack): Lack[] {
    return missing ? [lack] : [];
}

function missingResources(player: Player, cost: Cost): Lack[] {
    const missing: Cost = {
        material: Math.max(0, cost.material - player.material),
        ether: Math.max(0, cost.ether - player.ether),
        population: 0,
    };
    return lackIf(!canAfford(player, cost), { kind: "resources", missing });
}

/**
 * Every building and ship of the player's race, each with why it cannot be ordered on the island now, whatever the
 * tile, and what it would wait for in the yard, for the build menus
 */
export function constructionOrders(game: Game, player: Player, island: Island): ConstructionOrder[] {
    const order = (def: BuildingDef | ShipDef, unique: boolean): ConstructionOrder => {
        const missing = startLacks(game, player, island, def);
        return {
            type: def.type,
            cost: { ...def.cost },
            timeCost: def.baseBuildTime,
            inQueue: island.yard.filter((p) => p.type === def.type).length,
            lacks: [
                ...missing.filter((lack) => refusesOrder(island, lack)),
                ...lackIf(unique, { kind: "unique" }),
                ...lackIf(island.yard.length >= MAX_YARD, { kind: "yardFull" }),
            ],
            waits: missing.filter((lack) => !refusesOrder(island, lack)),
        };
    };
    return [
        ...BUILDINGS.filter((def) => def.race === player.race).map((def) =>
            order(def, brokenUniqueness(game, player, island, def) !== null),
        ),
        ...SHIPS.filter((def) => def.race === player.race).map((def) => order(def, false)),
    ];
}

function getOwnedIsland(game: Game, playerId: number, islandId: number): { player: Player; island: Island } {
    const player = getPlayer(game, playerId);
    if (!player) throw new GameRuleError("Player not found");
    const island = getIsland(game, islandId);
    if (!island) throw new GameRuleError("Island not found");
    if (island.ownerId !== player.id) throw new GameRuleError("You must own the island to do this");
    return { player, island };
}

/**
 * Add a building construction order to the queue. It costs nothing until it starts.
 * @throws GameRuleError if the order is refused
 */
export function enqueueBuildingOrder(
    game: Game,
    playerId: number,
    islandId: number,
    type: BuildingType,
    x: number,
    y: number,
) {
    const { player, island } = getOwnedIsland(game, playerId, islandId);
    if (!isBuildingType(type)) throw new GameRuleError("Invalid building type");

    const def = getBuildingDef(type);
    if (!def) throw new GameRuleError(`Unknown building type ${type}`);
    const reason = checkBuilding(game, player, island, type, x, y);
    if (reason) throw new GameRuleError(reason);

    island.yard.push({
        id: newProductionId(game),
        kind: "building",
        type,
        x,
        y,
        started: false,
        progress: 0,
        cost: { ...def.cost },
    });
    startNextProduction(game, island);
}

/**
 * Add `count` ships to the queue in one order (`BuildShip(n)`). The order is
 * checked once; each ship is checked again, and paid for, when it starts.
 * @throws GameRuleError if the order is refused
 */
export function enqueueShipOrder(game: Game, playerId: number, islandId: number, type: ShipType, count = 1) {
    const { player, island } = getOwnedIsland(game, playerId, islandId);
    if (!isShipType(type)) throw new GameRuleError("Invalid ship type");
    if (!Number.isInteger(count) || count < 1) throw new GameRuleError("Invalid number of ships");

    const def = getShipDef(type);
    if (!def) throw new GameRuleError(`Unknown ship type ${type}`);
    const reason = checkOrder(game, player, island, def, count);
    if (reason) throw new GameRuleError(reason);

    for (let i = 0; i < count; i++) {
        island.yard.push({
            id: newProductionId(game),
            kind: "ship",
            type,
            started: false,
            progress: 0,
            cost: { ...def.cost },
        });
    }
    startNextProduction(game, island);
}

/**
 * Try to start the production at the head of the queue.
 * Resources are paid when production starts. While the head item cannot be
 * built (`startLacks`) it stays queued, the items behind it wait too, and it
 * is retried on the next tick. A head that was started before (and moved
 * back) is not paid for again.
 * @returns whether the head production is started
 */
export function startNextProduction(game: Game, island: Island): boolean {
    const player = ownerOf(game, island);
    const production = island.yard[0];
    if (!player || !production) return false;
    if (production.started) return true;

    const waits = headWaits(game, island);
    if (waits.length > 0) {
        const reasons = waits.map((lack) => lack.kind).join(", ");
        logger.debug("island %d: cannot start %s yet: %s", island.id, production.type, reasons);
        return false;
    }

    if (production.kind === "building") {
        const def = getBuildingDef(production.type);
        if (!def) return false;
        island.placedBuildings.push({
            type: production.type,
            size: def.size,
            x: production.x,
            y: production.y,
            id: newBuildingId(game),
            maxLife: def.life,
            life: 0,
            progress: 0.01,
        });
        // A new building clears the ruins it stands on
        const footprint = buildingFootprint(production.x, production.y, def.size);
        island.ruins = island.ruins.filter((ruin) => {
            const covered = buildingFootprint(ruin.x, ruin.y, getBuildingDef(ruin.type)?.size ?? 1);
            return !covered.some((r) => footprint.some((t) => t.x === r.x && t.y === r.y));
        });
    }

    production.started = true;
    pay(player, production.cost);
    logger.debug("island %d: started %s", island.id, production.type);
    return true;
}

/**
 * Advance the production queue of an island by one tick: start the head item
 * if needed, add one tick of progress at the current duration, and finish it
 * when done. Nothing progresses while the island has nobody or while the head
 * lacks a required building or technology. A finished ship waits at the head
 * of the queue until the island has its population cost.
 */
export function updateProductionQueue(game: Game, island: Island) {
    const player = ownerOf(game, island);
    if (!player) return;

    const production = island.yard[0];
    if (!production) return;

    if (!startNextProduction(game, island)) return;

    if (production.progress < 1 && !isPaused(game, island, production)) {
        const next = production.progress + 1 / productionDuration(game, island, production);
        // 1/d added d times can fall just short of 1
        production.progress = next >= 1 - 1e-9 ? 1 : next;
    }

    if (production.kind === "building") {
        const building = findPlacedBuilding(island, production.x, production.y);
        if (building) {
            building.progress = Math.max(0.01, production.progress);
            // archive/web/src/Yard.hx addProductionDamages: damage taken while under construction stays
            building.life = Math.max(0, Math.floor(building.maxLife * building.progress) - (production.damage ?? 0));
        }
    }

    if (production.progress < 1) return;
    // archive/web/src/Yard.hx computeProduction
    if (production.kind === "ship") {
        if (island.population < production.cost.population) return;
        island.population -= production.cost.population;
        addShipToIsland(game, island, production.type);
        addNews(island, { tick: game.currentTime, kind: IslandNewsKind.NEW_SHIP, ship: production.type });
        addEscort(game, player, island, production.type);
    } else {
        addNews(island, { tick: game.currentTime, kind: IslandNewsKind.NEW_BUILDING, building: production.type });
    }
    addPower(player, production.cost);
    island.yard.shift();
    // the next item starts at once, as in Yard.computeProduction
    startNextProduction(game, island);
}

/**
 * ESCORT: a finished ship that is not an Apicopter comes with an Apicopter,
 * when the island has an inhabitant to spare (archive/web/src/Yard.hx computeProduction)
 */
function addEscort(game: Game, player: Player, island: Island, type: ShipType) {
    if (type === ShipType.APICOPTER || !isTechnologyActive(player, Technology.ESCORT)) return;
    const def = getShipDef(ShipType.APICOPTER);
    if (!def || island.population <= 1 || !hasRoomForShip(game, player, ShipType.APICOPTER)) return;
    island.population -= 1;
    addShipToIsland(game, island, ShipType.APICOPTER);
    addPower(player, def.cost);
    addNews(island, { tick: game.currentTime, kind: IslandNewsKind.NEW_SHIP, ship: ShipType.APICOPTER });
}

/**
 * @returns the building under construction or built with this anchor
 */
function findPlacedBuilding(island: Island, x: number, y: number) {
    return island.placedBuildings.find((b) => b.x === x && b.y === y);
}

/**
 * @returns the first and last index cancelled by a cancel at `index`: with `group`,
 * the run of not yet started ships of the same type around it, as the yard panel
 * stacks them (archive/client/jeu/src/inter/pan/Yard.hx)
 */
function cancelRange(yard: Production[], index: number, group: boolean): [number, number] {
    const target = yard[index];
    if (!group || target?.kind !== "ship" || target.started) return [index, index];
    const stacks = (p: Production | undefined) => p?.kind === "ship" && !p.started && p.type === target.type;
    let first = index;
    let last = index;
    while (stacks(yard[first - 1])) first--;
    while (stacks(yard[last + 1])) last++;
    return [first, last];
}

/**
 * @returns the place in the yard of the item with this id
 * @throws GameRuleError if it is not there (finished or cancelled since the player saw it)
 */
function yardIndexOf(island: Island, id: number): number {
    const index = island.yard.findIndex((p) => p.id === id);
    if (index < 0) throw new GameRuleError("This construction is no longer in the yard");
    return index;
}

/**
 * Cancel an item of the yard, or with `group` its whole stack. A started item
 * gives back its full cost, and its units since they are derived from the yard;
 * a building under construction is removed from the island.
 * Port of archive/web/src/Yard.hx cancelProduction.
 * @throws GameRuleError if the order is refused
 */
export function cancelProduction(game: Game, playerId: number, islandId: number, id: number, group = false) {
    const { player, island } = getOwnedIsland(game, playerId, islandId);
    const index = yardIndexOf(island, id);

    const [first, last] = cancelRange(island.yard, index, group);
    const cancelled = island.yard.splice(first, last - first + 1);
    for (const production of cancelled) {
        if (!production.started) continue;
        refund(player, production.cost);
        if (production.kind === "building") {
            const building = findPlacedBuilding(island, production.x, production.y);
            if (building && building.progress < 1) {
                island.placedBuildings = island.placedBuildings.filter((b) => b !== building);
            }
        }
    }
    logger.debug("island %d: cancelled %d item(s) from %d", island.id, cancelled.length, first);
    if (first === 0) startNextProduction(game, island);
}

/**
 * Move the item `id` to the place of the item `destId`. Started items keep their
 * progress, but at most MAX_STARTED_PRODUCTIONS items may be started: a move
 * that would start one more is refused.
 * Port of archive/web/src/Yard.hx swapProduction.
 * @throws GameRuleError if the order is refused
 */
export function swapProduction(game: Game, playerId: number, islandId: number, id: number, destId: number) {
    const { island } = getOwnedIsland(game, playerId, islandId);
    const { yard } = island;
    const index = yardIndexOf(island, id);
    const target = yardIndexOf(island, destId);
    if (target === index) return;

    const reordered = [...yard];
    const [moved] = reordered.splice(index, 1);
    if (!moved) return;
    reordered.splice(target, 0, moved);

    // Datas.hx MAX_STARTED_PROD_LIMIT_REACHED: the new head would be one more started item
    const started = yard.filter((p) => p.started).length;
    if (started >= MAX_STARTED_PRODUCTIONS && reordered[0]?.started === false) {
        throw new GameRuleError(`At most ${MAX_STARTED_PRODUCTIONS} constructions can be in progress at once`);
    }

    island.yard = reordered;
    startNextProduction(game, island);
}

/**
 * @returns a new unit at full life for its owner's technologies
 */
export function createUnit(game: Game, owner: Player, def: ShipDef): Unit {
    return {
        id: newUnitId(game),
        type: def.type,
        life: effectiveShipStats(def, owner.technologies).maxLife,
        status: [],
    };
}

/**
 * Add a ship to the island's fleet. The fleet belongs to the island owner.
 */
export function addShipToIsland(game: Game, island: Island, type: ShipType) {
    const def = getShipDef(type);
    if (!def) {
        logger.warn("ship type %s does not exist", type);
        return;
    }
    const owner = ownerOf(game, island);
    if (!owner) {
        logger.warn("cannot add a ship to unowned island %d", island.id);
        return;
    }
    addUnits(island, owner.id, [createUnit(game, owner, def)]);
}
