import { getBuildingDef, type Income, type IslandModifier } from "@skywar/common";
import { getLogger } from "../logger.ts";
import type { Game, GameConfig, Island, Player } from "../state.ts";

const logger = getLogger("economy");

/** Used as "never" for durations expressed in ticks */
export const NEVER = 1_000_000_000;

/**
 * Food, attack, defense and view granted by the island's finished buildings
 */
export function islandModifiers(island: Island): IslandModifier {
    const total: IslandModifier = { food: 0, attack: 0, defense: 0, view: 0 };
    for (const building of island.placedBuildings) {
        if (building.progress < 1) continue;
        const mod = getBuildingDef(building.type)?.islandModifier;
        if (!mod) continue;
        total.food += mod.food;
        total.attack += mod.attack;
        total.defense += mod.defense;
        total.view += mod.view;
    }
    return total;
}

/**
 * Resources produced by the island every tick
 */
export function islandIncome(island: Island): Income {
    // TODO(phase-5): player modifiers
    const income: Income = { material: 0, ether: 0 };
    for (const building of island.placedBuildings) {
        if (building.progress < 1) continue;
        const def = getBuildingDef(building.type);
        if (def) {
            income.material += def.tickResources.material;
            income.ether += def.tickResources.ether;
        }
    }
    return income;
}

/**
 * @returns the time it takes for the population to grow, in ticks
 */
export function populationGrowTime(config: GameConfig, food: number, people: number): number {
    if (people >= food) return NEVER;
    return Math.max(
        1,
        config.TIME_FACTOR * config.POPULATION_GROW_TIME_RATIO * Math.floor(240 / Math.min(20, food - people)),
    );
}

/**
 * @returns the time it takes for the population to starve, in ticks
 */
export function populationStarveTime(config: GameConfig, food: number, people: number): number {
    const limit = food + config.FOOD_STARVATION_LIMIT;
    if (people <= limit) return NEVER;
    return config.TIME_FACTOR * Math.floor(240 / Math.min(20, people - limit));
}

// TODO(phase-0): not applied to build times yet
export function populationBuildBonus(people: number): number {
    if (people === 0) return NEVER;
    const p = Math.max(0.5, people / 2);
    return Math.pow(4 / p, 0.5);
}

/**
 * One tick of the island's economy: resource income for its owner and population growth.
 */
export function produceResources(game: Game, owner: Player, island: Island) {
    const { config } = game;
    const income = islandIncome(island);
    owner.material = Math.min(owner.material + income.material, config.MAX_RESOURCE);
    owner.ether = Math.min(owner.ether + income.ether, config.MAX_RESOURCE);

    // population growth, measured in ticks
    const growTime = populationGrowTime(config, islandModifiers(island).food, island.population);
    if (growTime >= NEVER) {
        island.lastPopulationGainTick = game.currentTime;
    } else if (game.currentTime - island.lastPopulationGainTick >= growTime) {
        island.population += 1;
        island.lastPopulationGainTick = game.currentTime;
        logger.debug("island %d: population grows to %d", island.id, island.population);
    }
}
