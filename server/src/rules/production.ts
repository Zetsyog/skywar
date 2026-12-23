import {
    BuildingType,
    isBuildingType,
    isShipType,
    Race,
    SHIPS,
    BUILDINGS,
    getBuildingDef,
    getShipDef,
    type BuildingDef,
    type ConstructionOrder,
    type ShipDef,
    type ShipType,
    type Unit,
} from "@skywar/common";
import { getIsland, getPlayer, newBuildingId, newUnitId } from "../game.ts";
import { hasBuilding } from "../island.ts";
import { getLogger } from "../logger.ts";
import { canAfford, pay } from "../player.ts";
import type { Game, GameConfig, Island, Player, Production } from "../state.ts";
import { NEVER, populationBuildBonus } from "./economy.ts";
import { GameRuleError } from "./errors.ts";
import { checkBuildingPlacement } from "./placement.ts";
import { hasRoomForShip } from "./units.ts";

const logger = getLogger("production");

/** Ship build time multiplier per finished Factory (`Factory.SHIP_PRODUCTION_FACTOR`) */
export const FACTORY_SHIP_FACTOR = 0.9;

export function requirementsMet(island: Island, def: BuildingDef | ShipDef): boolean {
    return def.buildingRequirements.every((req) => hasBuilding(island, req));
}

export function technologiesMet(player: Player, def: BuildingDef | ShipDef): boolean {
    return def.technologyRequirements.every((tech) => player.technologies.includes(tech));
}

/**
 * Conditions to start building, checked at enqueue and again when the
 * order reaches the head of the queue (resources may have been spent).
 * @returns null when allowed, otherwise the reason it is refused
 */
export function checkBuildingStart(player: Player, island: Island, type: BuildingType): string | null {
    const def = getBuildingDef(type);
    if (!def) return `Unknown building type ${type}`;
    if (!requirementsMet(island, def)) return "Missing required buildings";
    if (!technologiesMet(player, def)) return "Missing required technologies";
    if (!canAfford(player, def.cost)) return "Not enough resources";
    // strict, as in BuildingLogic.canBuild: the island needs at least one inhabitant
    if (island.population <= def.cost.population) return "Not enough population";
    return null;
}

/**
 * Check every rule for ordering a building: placement and start conditions.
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
    return checkBuildingPlacement(game, player, island, type, x, y) ?? checkBuildingStart(player, island, type);
}

/**
 * Conditions to start a ship (archive/com/ShipLogic.hx canBuild). Its population is only checked when it is finished.
 * @returns null when allowed, otherwise the reason it is refused
 */
export function checkShip(game: Game, player: Player, island: Island, type: ShipType): string | null {
    const def = getShipDef(type);
    if (!def) return `Unknown ship type ${type}`;
    if (!requirementsMet(island, def)) return "Missing required buildings";
    if (!technologiesMet(player, def)) return "Missing required technologies";
    if (!canAfford(player, def.cost)) return "Not enough resources";
    // Lang.hx POP_LIMIT
    if (!hasRoomForShip(game, player, type)) return "You have reached the maximum number of units";
    return null;
}

/**
 * @returns the build time of a building on an island, in ticks, before the population bonus
 */
export function buildingBuildTime(config: GameConfig, island: Island, def: BuildingDef): number {
    const baseTime = def.baseBuildTime * config.TIME_FACTOR * config.BUILDING_BTIME_RATIO;
    let bonus = 1.0;
    if (def.race === Race.RACE0 && hasBuilding(island, BuildingType.ARCHITECT)) {
        bonus *= 0.7;
    }
    return Math.max(1, Math.floor(baseTime * bonus));
}

/**
 * @returns the build time of a ship on an island, in ticks, before the population bonus
 */
export function shipBuildTime(config: GameConfig, island: Island, def: ShipDef): number {
    const baseTime = def.baseBuildTime * config.TIME_FACTOR * config.SHIP_BTIME_RATIO;
    let bonus = 1.0;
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
    let islandTime: number;
    if (production.kind === "building") {
        const def = getBuildingDef(production.type);
        if (!def) return NEVER;
        islandTime = buildingBuildTime(game.config, island, def);
    } else {
        const def = getShipDef(production.type);
        if (!def) return NEVER;
        islandTime = shipBuildTime(game.config, island, def);
    }
    return Math.max(1, Math.round(populationBuildBonus(island.population) * islandTime));
}

/**
 * Buildings and ships whose required buildings and technologies the player has on the island
 */
export function availableConstructions(player: Player, island: Island): ConstructionOrder[] {
    return [...BUILDINGS, ...SHIPS]
        .filter((def) => requirementsMet(island, def) && technologiesMet(player, def))
        .map((def) => ({
            type: def.type,
            cost: { ...def.cost },
            timeCost: def.baseBuildTime,
            inQueue: island.yard.filter((p) => p.type === def.type).length,
        }));
}

function getOwnedIsland(game: Game, playerId: number, islandId: number): { player: Player; island: Island } {
    const player = getPlayer(game, playerId);
    if (!player) throw new GameRuleError("Player not found");
    const island = getIsland(game, islandId);
    if (!island) throw new GameRuleError("Island not found");
    if (island.ownerId !== player.id) throw new GameRuleError("You must own the island to start construction on it");
    return { player, island };
}

/**
 * Add a building construction order to the queue.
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
        kind: "building",
        type,
        x,
        y,
        started: false,
        progress: 0,
        cost: { ...def.cost },
    });
    if (!island.yard[0]?.started) startNextProduction(game, island);
}

/**
 * Add a ship construction order to the queue.
 * @throws GameRuleError if the order is refused
 */
export function enqueueShipOrder(game: Game, playerId: number, islandId: number, type: ShipType) {
    const { player, island } = getOwnedIsland(game, playerId, islandId);
    if (!isShipType(type)) throw new GameRuleError("Invalid ship type");

    const def = getShipDef(type);
    if (!def) throw new GameRuleError(`Unknown ship type ${type}`);
    const reason = checkShip(game, player, island, type);
    if (reason) throw new GameRuleError(reason);

    island.yard.push({
        kind: "ship",
        type,
        started: false,
        progress: 0,
        cost: { ...def.cost },
    });
    if (!island.yard[0]?.started) startNextProduction(game, island);
}

/**
 * Try to start the production at the head of the queue.
 * Resources are paid when production starts. If the head item cannot be
 * built yet (not enough resources, requirements lost) it stays queued and
 * is retried on the next tick.
 * @returns whether the production started
 */
export function startNextProduction(game: Game, island: Island): boolean {
    const player = island.ownerId === null ? undefined : getPlayer(game, island.ownerId);
    const production = island.yard[0];
    if (!player || !production) return false;

    const reason =
        production.kind === "building"
            ? checkBuildingStart(player, island, production.type)
            : checkShip(game, player, island, production.type);
    if (reason !== null) {
        logger.debug("island %d: cannot start %s yet: %s", island.id, production.type, reason);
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
    }

    production.started = true;
    pay(player, production.cost);
    logger.debug("island %d: started %s", island.id, production.type);
    return true;
}

/**
 * Advance the production queue of an island by one tick: start the head item
 * if needed, add one tick of progress at the current duration, and finish it
 * when done. Nothing progresses while the island has nobody. A finished ship
 * waits at the head of the queue until the island has its population cost.
 */
export function updateProductionQueue(game: Game, island: Island) {
    if (island.ownerId === null) return;

    const production = island.yard[0];
    if (!production) return;

    if (!production.started && !startNextProduction(game, island)) {
        return;
    }

    if (production.progress < 1 && island.population > 0) {
        const next = production.progress + 1 / productionDuration(game, island, production);
        // 1/d added d times can fall just short of 1
        production.progress = next >= 1 - 1e-9 ? 1 : next;
    }

    if (production.kind === "building") {
        const building = island.placedBuildings.find((b) => b.x === production.x && b.y === production.y);
        if (building) {
            building.progress = Math.max(0.01, production.progress);
            building.life = Math.floor(building.maxLife * building.progress);
        }
    }

    if (production.progress < 1) return;
    if (production.kind === "ship") {
        if (island.population < production.cost.population) return;
        island.population -= production.cost.population;
        addShipToIsland(game, island, production.type);
    }
    island.yard.shift();
    // the next item starts at once, as in Yard.computeProduction
    startNextProduction(game, island);
}

export function createUnit(game: Game, def: ShipDef): Unit {
    // TODO(phase-3): capacities
    return {
        id: newUnitId(game),
        type: def.type,
        life: def.life,
        maxLife: def.life,
        power: def.power,
        armor: def.armor,
        speed: def.speed,
        range: def.range,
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
    if (island.ownerId === null) {
        logger.warn("cannot add a ship to unowned island %d", island.id);
        return;
    }
    island.fleet ??= { ownerId: island.ownerId, units: [] };
    island.fleet.units.push(createUnit(game, def));
}
