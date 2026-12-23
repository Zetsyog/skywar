/**
 * Effects of particular buildings, as hooks per building type instead of
 * conditions spread over the other rules. Each hook runs once per finished
 * building of its type: the original calls them per building (inferred, the
 * server loop that calls them is not in the archive).
 *
 * TODO(phase-7): Race1 hooks (Mine, Purification tank, Source, Forest, Temple, Stone forge, Magic tree)
 */
import { BuildingType, getBuildingDef, ShipStatus, Technology, type Income } from "@skywar/common";
import { fleetOf } from "../island.ts";
import type { Game, Island, Player } from "../state.ts";
import { fireArchimortar } from "./combat/archimortar.ts";
import { unitStats } from "./units.ts";

/** Life given back to a damaged unit by a Workshop with RESTORE, per cycle */
export const RESTORE_REPAIR = 5;
/** Life given back to every building by a Fire station, per cycle */
export const FIRE_STATION_REPAIR = 1;
/** ROYAL_CHIMNEY turns this much ether into this much material, per cycle */
export const ROYAL_CHIMNEY_ETHER = 1;
export const ROYAL_CHIMNEY_MATERIAL = 3;

interface BuildingEffect {
    /** Resources added to the island's income, every cycle */
    extraIncome?: (owner: Player, island: Island) => Income;
    /** Runs every cycle */
    onCycle?: (game: Game, owner: Player, island: Island) => void;
}

const NO_INCOME: Income = { material: 0, ether: 0 };

const BUILDING_EFFECTS: Partial<Record<BuildingType, BuildingEffect>> = {
    // ROYAL_CHIMNEY: the townhall turns ether into material (the rate is from Lang.hx IGH_RESEARCH, the cycle inferred)
    [BuildingType.TOWNHALL]: {
        onCycle: (game, owner) => {
            if (!owner.technologies.includes(Technology.ROYAL_CHIMNEY) || owner.ether < ROYAL_CHIMNEY_ETHER) return;
            owner.ether -= ROYAL_CHIMNEY_ETHER;
            owner.material = Math.min(game.config.MAX_RESOURCE, owner.material + ROYAL_CHIMNEY_MATERIAL);
        },
    },
    // archive/com/Race1.hx Fountain.computeTick: STERILIZING_BATH cures one unit per Fountain,
    // Parasite first, then Poison. Only the owner's units are cured (inferred).
    [BuildingType.FOUNTAIN]: {
        onCycle: (_game, owner, island) => {
            if (!owner.technologies.includes(Technology.STERILIZING_BATH)) return;
            for (const unit of fleetOf(island, owner.id)?.units ?? []) {
                const cured = unit.status.includes(ShipStatus.PARASITE) ? ShipStatus.PARASITE : ShipStatus.POISON;
                if (!unit.status.includes(cured)) continue;
                unit.status = unit.status.filter((s) => s !== cured);
                return;
            }
        },
    },
    // archive/com/Race0.hx Quarry.getExtraTickResources
    [BuildingType.QUARRY]: {
        extraIncome: (owner) =>
            owner.technologies.includes(Technology.GEOLOGY) ? { material: 1, ether: 0 } : NO_INCOME,
    },
    // archive/com/Race0.hx Pump.getExtraTickResources
    [BuildingType.PUMP]: {
        extraIncome: (owner) =>
            owner.technologies.includes(Technology.ETHERODUC) ? { material: 0, ether: 1 } : NO_INCOME,
    },
    // archive/com/Race0.hx Workshop.computeTick: repairs the first damaged unit only
    [BuildingType.WORKSHOP]: {
        onCycle: (_game, owner, island) => {
            if (!owner.technologies.includes(Technology.RESTORE)) return;
            for (const unit of fleetOf(island, owner.id)?.units ?? []) {
                const { maxLife } = unitStats(owner, unit);
                if (unit.life >= maxLife) continue;
                unit.life = Math.min(maxLife, unit.life + RESTORE_REPAIR);
                return;
            }
        },
    },
    // archive/com/Race0.hx Archimortar.computeTick
    [BuildingType.ARCHIMORTAR]: { onCycle: fireArchimortar },
    // archive/com/Race0.hx FireStation.computeTick
    [BuildingType.FIRE_STATION]: {
        onCycle: (_game, _owner, island) => {
            for (const building of island.placedBuildings) {
                if (building.progress < 1) continue;
                const life = getBuildingDef(building.type)?.life ?? building.maxLife;
                if (building.life < life) building.life = Math.min(life, building.life + FIRE_STATION_REPAIR);
            }
        },
    },
};

function finishedBuildingTypes(island: Island): BuildingType[] {
    return island.placedBuildings.filter((b) => b.progress >= 1).map((b) => b.type);
}

/**
 * @returns the income the island's buildings add to their table income, for its owner
 */
export function extraIncome(owner: Player, island: Island): Income {
    const total: Income = { material: 0, ether: 0 };
    for (const type of finishedBuildingTypes(island)) {
        const income = BUILDING_EFFECTS[type]?.extraIncome?.(owner, island);
        if (!income) continue;
        total.material += income.material;
        total.ether += income.ether;
    }
    return total;
}

/**
 * Run the per-cycle effects of the island's finished buildings
 */
export function runCycleEffects(game: Game, owner: Player, island: Island) {
    for (const type of finishedBuildingTypes(island)) {
        BUILDING_EFFECTS[type]?.onCycle?.(game, owner, island);
    }
}
