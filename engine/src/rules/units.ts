/**
 * The unit limit. Units are derived from the state, never stored: the
 * original kept a counter (`GameUser.units`) and had to give units back by
 * hand on every cancel and loss.
 */
import {
    effectiveShipStats,
    getBuildingDef,
    getShipDef,
    Technology,
    type FleetAttribute,
    type ShipDef,
    type ShipStats,
    type ShipType,
} from "@skywar/common";
import { ownedIslands } from "../game.ts";
import { fleetOf } from "../island.ts";
import type { Game, Player, Unit } from "../state.ts";

/**
 * @returns the table entry of a unit's type
 * @throws Error if the type has none: units are only made from table entries
 */
export function unitDef(unit: Unit): ShipDef {
    const def = getShipDef(unit.type);
    if (!def) throw new Error(`unit ${unit.id.toString()} has type ${unit.type}, which has no table entry`);
    return def;
}

/**
 * @returns the stats of a unit for its owner, in a fleet with these attributes
 */
export function unitStats(owner: Player, unit: Unit, attributes: readonly FleetAttribute[] = []): ShipStats {
    return effectiveShipStats(unitDef(unit), owner.technologies, attributes);
}

/** Unit limit added by COMMUNICATION (docs/ROADMAP.md, Economy and yard) */
export const COMMUNICATION_MAX_UNITS = 30;

/**
 * @returns the units a ship counts for: its population cost, at least 1 (archive/com/ShipLogic.hx getUnitsCost)
 */
export function unitCost(type: ShipType): number {
    return Math.max(1, getShipDef(type)?.cost.population ?? 0);
}

/**
 * @returns the units of a player: its ships, stationed or travelling, plus the ships being built.
 * As in the original, a ship counts from the moment its production starts (Yard.startNextProduction).
 */
export function playerUnits(game: Game, player: Player): number {
    let units = 0;
    for (const island of game.islands) {
        for (const unit of fleetOf(island, player.id)?.units ?? []) units += unitCost(unit.type);
    }
    for (const travel of game.travels) {
        if (travel.ownerId !== player.id) continue;
        for (const unit of travel.units) units += unitCost(unit.type);
    }
    for (const island of ownedIslands(game, player.id)) {
        for (const production of island.yard) {
            if (production.kind === "ship" && production.started) units += unitCost(production.type);
        }
    }
    return units;
}

/**
 * @returns the most units a player may have: the unit limit of its finished buildings,
 * plus COMMUNICATION, capped at MAX_UNITS
 */
export function maxUnits(game: Game, player: Player): number {
    let total = player.technologies.includes(Technology.COMMUNICATION) ? COMMUNICATION_MAX_UNITS : 0;
    for (const island of ownedIslands(game, player.id)) {
        for (const building of island.placedBuildings) {
            if (building.progress < 1) continue;
            total += getBuildingDef(building.type)?.playerModifier.maxUnits ?? 0;
        }
    }
    return Math.min(total, game.config.MAX_UNITS);
}

/**
 * @returns whether the player may start one more ship of this type (archive/com/ShipLogic.hx canBuild)
 */
export function hasRoomForShip(game: Game, player: Player, type: ShipType): boolean {
    return playerUnits(game, player) + unitCost(type) <= maxUnits(game, player);
}
