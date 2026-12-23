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
import type { Game, GameConfig, Island, Player } from "../state.ts";
import { GameRuleError } from "./errors.ts";
import { checkBuildingPlacement } from "./placement.ts";

const logger = getLogger("production");

export function requirementsMet(island: Island, def: BuildingDef | ShipDef): boolean {
    return def.buildingRequirements.every((req) => hasBuilding(island, req));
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
    // TODO(phase-5): technology requirements
    if (!canAfford(player, def.cost)) return "Not enough resources";
    if (island.population < def.cost.population) return "Not enough population";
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
 * @returns null when allowed, otherwise the reason it is refused
 */
export function checkShip(player: Player, island: Island, type: ShipType): string | null {
    const def = getShipDef(type);
    if (!def) return `Unknown ship type ${type}`;
    if (!requirementsMet(island, def)) return "Missing required buildings";
    // TODO(phase-5): technology requirements
    if (!canAfford(player, def.cost)) return "Not enough resources";
    if (island.population < def.cost.population) return "Not enough population";
    return null;
}

/**
 * @returns the build time of a building on an island, in ticks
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
 * @returns the build time of a ship on an island, in ticks
 */
export function shipBuildTime(config: GameConfig, island: Island, def: ShipDef): number {
    const baseTime = def.baseBuildTime * config.TIME_FACTOR * config.SHIP_BTIME_RATIO;
    let bonus = 1.0;
    if (def.race === Race.RACE0 && hasBuilding(island, BuildingType.ARCHITECT)) {
        bonus *= 0.8;
        // TODO(phase-0): ×0.9 per Factory
    }
    return Math.max(1, Math.floor(baseTime * bonus));
}

/**
 * Buildings and ships whose required buildings are present on the island
 */
export function availableConstructions(island: Island): ConstructionOrder[] {
    return [...BUILDINGS, ...SHIPS]
        .filter((def) => requirementsMet(island, def))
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
        duration: buildingBuildTime(game.config, island, def),
        start: -1,
        cost: { ...def.cost },
    });
    updateProductionQueue(game, island);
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
    const reason = checkShip(player, island, type);
    if (reason) throw new GameRuleError(reason);

    island.yard.push({
        kind: "ship",
        type,
        duration: shipBuildTime(game.config, island, def),
        start: -1,
        cost: { ...def.cost },
    });
    updateProductionQueue(game, island);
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
            : checkShip(player, island, production.type);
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

    production.start = game.currentTime;
    island.population -= production.cost.population;
    pay(player, production.cost);
    logger.debug("island %d: started %s (%d ticks)", island.id, production.type, production.duration);
    return true;
}

/**
 * Advance the production queue of an island by one step:
 * start the head item if needed, update its progress, and finish it when done.
 */
export function updateProductionQueue(game: Game, island: Island) {
    if (island.ownerId === null) return;

    const production = island.yard[0];
    if (!production) return;

    if (production.start === -1 && !startNextProduction(game, island)) {
        return;
    }

    const progress =
        production.duration <= 0 ? 1 : Math.max(0.01, (game.currentTime - production.start) / production.duration);

    if (production.kind === "building") {
        const building = island.placedBuildings.find((b) => b.x === production.x && b.y === production.y);
        if (building) {
            building.progress = Math.min(1, progress);
            building.life = Math.floor(building.maxLife * building.progress);
        }
    }

    if (progress >= 1) {
        if (production.kind === "ship") {
            addShipToIsland(game, island, production.type);
        }
        island.yard.shift();
    }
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
