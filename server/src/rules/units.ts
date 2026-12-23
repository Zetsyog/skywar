/**
 * The unit limit. Units are derived from the state, never stored: the
 * original kept a counter (`GameUser.units`) and had to give units back by
 * hand on every cancel and loss.
 */
import { getBuildingDef, getShipDef, Technology, type ShipType } from "@skywar/common";
import { ownedIslands } from "../game.ts";
import type { Game, Player } from "../state.ts";

/** Unit limit added by COMMUNICATION (docs/ROADMAP.md, Phase 1) */
export const COMMUNICATION_MAX_UNITS = 30;

/**
 * @returns the units a ship counts for: its population cost, at least 1 (archive/com/ShipLogic.hx getUnitsCost)
 */
export function unitCost(type: ShipType): number {
    return Math.max(1, getShipDef(type)?.cost.population ?? 0);
}

/**
 * @returns the units of a player: its ships, plus the ships being built.
 * As in the original, a ship counts from the moment its production starts (Yard.startNextProduction).
 */
export function playerUnits(game: Game, player: Player): number {
    let units = 0;
    for (const island of game.islands) {
        if (island.fleet?.ownerId === player.id) {
            for (const unit of island.fleet.units) units += unitCost(unit.type);
        }
    }
    // TODO(phase-2): units travelling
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
