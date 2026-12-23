/**
 * Lasting effects on units, every cycle: Regeneration, Poison, and the cure of Parasite.
 * The server loop that applied them is not in the archive: the rules come from the
 * capacity and technology descriptions in archive/com/Datas.hx and Lang.hx.
 */
import { hasCapacity, ShipCapacityType, ShipStatus, Technology } from "@skywar/common";
import { getPlayer } from "../../game.ts";
import type { Game, Player, Unit } from "../../state.ts";
import { unitStats } from "../units.ts";

/** Life regained per cycle with Regeneration */
export const REGENERATION_LIFE = 1;
/** Life lost per cycle to Poison, never below POISON_MIN_LIFE */
export const POISON_LIFE = 1;
export const POISON_MIN_LIFE = 1;

function updateUnit(owner: Player, unit: Unit) {
    const stats = unitStats(owner, unit);
    if (hasCapacity(stats, ShipCapacityType.REGENERATION) && unit.life < stats.maxLife) {
        unit.life = Math.min(stats.maxLife, unit.life + REGENERATION_LIFE);
    }
    if (unit.status.includes(ShipStatus.POISON) && unit.life > POISON_MIN_LIFE) {
        unit.life = Math.max(POISON_MIN_LIFE, unit.life - POISON_LIFE);
    }
    if (owner.technologies.includes(Technology.STERILIZING_BATH)) {
        unit.status = unit.status.filter((s) => s !== ShipStatus.PARASITE);
    }
}

/**
 * One cycle of unit statuses, for every unit, stationed or in flight
 */
export function updateUnitStatuses(game: Game) {
    const groups = [...game.islands.flatMap((i) => i.fleets), ...game.travels];
    for (const group of groups) {
        const owner = getPlayer(game, group.ownerId);
        if (!owner) continue;
        for (const unit of group.units) updateUnit(owner, unit);
    }
}
