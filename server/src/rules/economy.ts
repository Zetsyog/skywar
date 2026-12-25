import {
    BASE_VIEW,
    BuildingType,
    getBuildingDef,
    IslandNewsKind,
    Technology,
    type Income,
    type IslandModifier,
} from "@skywar/common";
import { ownerOf } from "../game.ts";
import { hasBuilding } from "../island.ts";
import { getLogger } from "../logger.ts";
import type { Game, GameConfig, Island, Player } from "../state.ts";
import { extraIncome } from "./effects.ts";

const logger = getLogger("economy");

/** Used as "never" for durations expressed in ticks */
export const NEVER = 1_000_000_000;

/** Food added by a Windmill for each Field on its island (archive/com/Race0.hx WindMill.BONUS) */
export const WINDMILL_FIELD_FOOD = 2;

/**
 * @returns the length of a cycle in ticks (the original TICK = 10 × TIME_FACTOR), at least 1
 */
export function cycleTicks(config: GameConfig): number {
    return Math.max(1, Math.round(config.TIME_UNITS_PER_CYCLE * config.TIME_FACTOR));
}

/**
 * @returns whether the current tick starts a new cycle, when income is paid
 */
export function isCycleTick(game: Game): boolean {
    return game.currentTime % cycleTicks(game.config) === 0;
}

/**
 * Food, attack, defense and view granted by the island's finished buildings.
 * A Windmill adds food per Field: derived here, where the original updated it
 * in WindMill.built / destroyed and Field.built / destroyed.
 */
export function islandModifiers(island: Island, technologies: readonly Technology[] = []): IslandModifier {
    const total: IslandModifier = { food: 0, attack: 0, defense: 0, view: 0 };
    for (const building of island.placedBuildings) {
        if (building.progress < 1) continue;
        const mod = getBuildingDef(building.type)?.islandModifier;
        if (!mod) continue;
        total.food += mod.food;
        total.attack += mod.attack;
        total.defense += mod.defense;
        // archive/com/BuildingLogic.hx built: the largest view wins
        total.view = Math.max(total.view, mod.view);
    }
    const fields = island.placedBuildings.filter((b) => b.type === BuildingType.FIELD && b.progress >= 1).length;
    if (hasBuilding(island, BuildingType.WINDMILL)) total.food += fields * WINDMILL_FIELD_FOOD;
    // archive/com/Race0.hx Field.built
    if (technologies.includes(Technology.FERTILIZER)) total.food += fields * FERTILIZER_FIELD_FOOD;
    if (technologies.includes(Technology.TRACTOR)) total.food += fields * TRACTOR_FIELD_FOOD;
    if (technologies.includes(Technology.BREEDING)) total.food += BREEDING_FOOD;
    return total;
}

/**
 * @returns how far the island sees on the map: its best view building, and at least BASE_VIEW
 */
export function islandViewRange(island: Island): number {
    return Math.max(BASE_VIEW, islandModifiers(island).view);
}

/**
 * Attack and defence of an island with no building. `db.Isle` is not in the archive (inferred):
 * the defence must be at least 1, as inhabitants are killed per `10 × defense` damage.
 */
export const ISLAND_BASE_ATTACK = 1;
export const ISLAND_BASE_DEFENSE = 1;
/** Food per Field with FERTILIZER and TRACTOR (archive/com/GamePlay.hx TEC_FERTILIZER_BONUS, TEC_TRACTOR_BONUS) */
export const FERTILIZER_FIELD_FOOD = 2;
export const TRACTOR_FIELD_FOOD = 4;
/** Food per island with BREEDING (archive/com/GamePlay.hx BREEDING_BONUS; where it applies is inferred) */
export const BREEDING_FOOD = 3;
/** archive/com/GamePlay.hx doMilitaryService */
export const MILITARY_SERVICE_BONUS = 1;
/** Attack added by STAKES (docs/ROADMAP.md, Phase 5, from the research description) */
export const STAKES_ATTACK_BONUS = 2;

/**
 * @returns the island's attack (damage done by each inhabitant in a fight) and defence
 * (inhabitants die per `10 × defense` damage), for its owner
 */
export function islandCombatStats(owner: Player | undefined, island: Island): { attack: number; defense: number } {
    const technologies = owner?.technologies ?? [];
    const modifiers = islandModifiers(island, technologies);
    let attack = ISLAND_BASE_ATTACK + modifiers.attack;
    let defense = ISLAND_BASE_DEFENSE + modifiers.defense;
    if (technologies.includes(Technology.MILITARY_SERVICE)) {
        attack += MILITARY_SERVICE_BONUS;
        defense += MILITARY_SERVICE_BONUS;
    }
    if (technologies.includes(Technology.STAKES)) attack += STAKES_ATTACK_BONUS;
    return { attack, defense };
}

/**
 * Resources produced by the island every cycle for its owner: the table income
 * of its finished buildings plus their effects (effects.ts)
 */
export function islandIncome(owner: Player, island: Island): Income {
    // TODO(phase-5): player modifiers
    const income = extraIncome(owner, island);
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

/**
 * Build time multiplier for the island's population (`GamePlay.getPopulationBuildBonus`):
 * twice as long with 2 people, half as long with 32, NEVER with nobody.
 */
export function populationBuildBonus(people: number): number {
    if (people === 0) return NEVER;
    const p = Math.max(0.5, people / 2);
    return Math.pow(4 / p, 0.5);
}

/**
 * One cycle of income: the island's resources go to its owner.
 */
export function produceIncome(game: Game, owner: Player, island: Island) {
    const { config } = game;
    const income = islandIncome(owner, island);
    owner.material = Math.min(owner.material + income.material, config.MAX_RESOURCE);
    owner.ether = Math.min(owner.ether + income.ether, config.MAX_RESOURCE);
}

/**
 * One tick of population change: the island grows when it has spare food,
 * and starves when it has more people than food + FOOD_STARVATION_LIMIT.
 */
export function updatePopulation(game: Game, island: Island) {
    const { config, currentTime } = game;
    const food = islandModifiers(island, ownerOf(game, island)?.technologies).food;
    const elapsed = currentTime - island.lastPopulationGainTick;

    const growTime = populationGrowTime(config, food, island.population);
    const starveTime = populationStarveTime(config, food, island.population);
    if (growTime < NEVER) {
        if (elapsed < growTime) return;
        island.population += 1;
        logger.debug("island %d: population grows to %d", island.id, island.population);
    } else if (starveTime < NEVER) {
        if (elapsed < starveTime) return;
        island.population -= 1;
        island.news.push({ tick: currentTime, kind: IslandNewsKind.STARVATION });
        logger.debug("island %d: population starves to %d", island.id, island.population);
    }
    island.lastPopulationGainTick = currentTime;
}
