/**
 * Orders given to units stationed on an island: land colonists, scrap units.
 */
import { GameEventKind, getShipDef, hasCapacity, IslandNewsKind, ShipCapacityType } from "@skywar/common";
import { addGameEvent, getIsland, getPlayer } from "../game.ts";
import { addNews, fleetOf, removeUnits } from "../island.ts";
import { getLogger } from "../log.ts";
import type { Game, Island, Player, Unit } from "../state.ts";
import { GameRuleError } from "./errors.ts";
import { unitStats } from "./units.ts";

const logger = getLogger("fleet");

export function requirePlayer(game: Game, id: number): Player {
    const player = getPlayer(game, id);
    if (!player) throw new GameRuleError("Player not found");
    return player;
}

export function requireIsland(game: Game, id: number): Island {
    const island = getIsland(game, id);
    if (!island) throw new GameRuleError("Island not found");
    return island;
}

/** @returns where the player's unit is: "island" when stationed, "travel" when flying, null when unknown */
function whereIs(game: Game, playerId: number, unitId: number): "island" | "travel" | null {
    if (game.islands.some((i) => fleetOf(i, playerId)?.units.some((u) => u.id === unitId))) return "island";
    if (game.travels.some((t) => t.ownerId === playerId && t.units.some((u) => u.id === unitId))) return "travel";
    return null;
}

/**
 * Check that these units are the player's and stand on the island (`_ErrorKind`
 * NO_UNIT_SELECTED, UNIT_IS_TRAVELING, UNIT_NOT_THERE)
 * @returns the units, in the order of `unitIds`
 * @throws GameRuleError if one is not there
 */
export function stationedUnits(game: Game, playerId: number, island: Island, unitIds: readonly number[]): Unit[] {
    if (unitIds.length === 0) throw new GameRuleError("Select at least one unit");
    if (new Set(unitIds).size !== unitIds.length) throw new GameRuleError("A unit is selected twice");
    const own = new Map(fleetOf(island, playerId)?.units.map((u) => [u.id, u]));
    return unitIds.map((id) => {
        const unit = own.get(id);
        if (unit) return unit;
        if (whereIs(game, playerId, id) === "travel") throw new GameRuleError(`Unit ${id.toString()} is travelling`);
        throw new GameRuleError(`Unit ${id.toString()} is not one of your units on this island`);
    });
}

/**
 * @returns whether the unit can land and colonise an island (capacity Colonization,
 * which PARACHUTE gives to Apicopters)
 */
export function isColonist(owner: Player, unit: Unit): boolean {
    return hasCapacity(unitStats(owner, unit), ShipCapacityType.COLONIZATION);
}

/**
 * Land colonists on a free island: it becomes the player's, with the colonists'
 * population cost as new inhabitants, and the colonists are gone
 * (archive/web/src/fight/Resolver.hx doColonization).
 */
export function colonize(game: Game, player: Player, island: Island, colonists: readonly Unit[]) {
    removeUnits(
        island,
        colonists.map((u) => u.id),
    );
    island.ownerId = player.id;
    island.population += colonists.reduce((total, u) => total + (getShipDef(u.type)?.cost.population ?? 0), 0);
    island.lastPopulationGainTick = game.currentTime;
    addNews(island, { tick: game.currentTime, kind: IslandNewsKind.COLONIZE, playerId: player.id });
    addGameEvent(game, {
        tick: game.currentTime,
        kind: GameEventKind.ISLE_WON,
        playerId: player.id,
        islandId: island.id,
    });
    logger.debug("island %d: colonised by player %d", island.id, player.id);
}

/**
 * Land the selected colonists on the free island where they stand (`Drop`). Selected
 * units without Colonization stay in the fleet.
 * @throws GameRuleError if the order is refused
 */
export function dropColonists(game: Game, playerId: number, islandId: number, unitIds: readonly number[]) {
    const player = requirePlayer(game, playerId);
    const island = requireIsland(game, islandId);
    const units = stationedUnits(game, player.id, island, unitIds);
    // Datas.hx ISLE_HAS_OWNER
    if (island.ownerId !== null) throw new GameRuleError("This island already has an owner");
    if (island.fleets.some((f) => f.ownerId !== player.id)) {
        throw new GameRuleError("Another player's units hold this island");
    }
    const colonists = units.filter((u) => isColonist(player, u));
    if (colonists.length === 0) throw new GameRuleError("None of the selected units can colonise");
    colonize(game, player, island, colonists);
}

/**
 * Scrap stationed units of the player (`DestroyUnits`). Nothing is refunded.
 * @throws GameRuleError if one is not the player's or is travelling
 */
export function destroyUnits(game: Game, playerId: number, unitIds: readonly number[]) {
    const player = requirePlayer(game, playerId);
    if (unitIds.length === 0) throw new GameRuleError("Select at least one unit");
    if (new Set(unitIds).size !== unitIds.length) throw new GameRuleError("A unit is selected twice");
    for (const id of unitIds) {
        const where = whereIs(game, player.id, id);
        if (where === "travel") throw new GameRuleError(`Unit ${id.toString()} is travelling`);
        if (where === null) throw new GameRuleError(`Unit ${id.toString()} is not one of your units`);
    }
    for (const island of game.islands) removeUnits(island, unitIds);
    logger.debug("player %d: scrapped %d unit(s)", player.id, unitIds.length);
}
