/**
 * The words for what a building brings (`buildingEffects` in @skywar/common), for its hint
 */
import {
    constructionName,
    technologyName,
    type BuildingEffect,
    type BuildingType,
    type EffectContext,
    type EffectSource,
    type EffectStat,
    type GameInfo,
    type IslandInfo,
} from "@skywar/common";

const STAT_NAMES: Record<EffectStat, string> = {
    food: "food",
    attack: "attack",
    defense: "defence",
    view: "view",
    material: "material per cycle",
    ether: "ether per cycle",
    research: "research speed",
    units: "unit limit",
};

/** @returns the amount with its sign; the research bonus as a percentage */
export function formatAmount(stat: EffectStat, amount: number): string {
    const value = stat === "research" ? `${Math.round(amount * 100).toString()}%` : amount.toString();
    return amount < 0 ? value : `+${value}`;
}

/** @returns "+6 food" */
export function effectTotal(effect: BuildingEffect): string {
    return `${formatAmount(effect.stat, effect.total)} ${STAT_NAMES[effect.stat]}`;
}

/** @returns what a part comes from: "base", a technology, or the buildings it counts ("3 Fields") */
export function sourceName(source: EffectSource): string {
    switch (source.kind) {
        case "base":
            return "base";
        case "technology":
            return technologyName(source.technology);
        case "buildings": {
            const name = constructionName(source.building);
            return source.count === 1 ? name : `${source.count.toString()} × ${name}`;
        }
    }
}

/**
 * @returns how buildings of the type add up, or null when each simply adds its amount
 */
export function stackingText(effect: BuildingEffect, type: BuildingType, ctx: EffectContext): string | null {
    switch (effect.stacking) {
        case "perBuilding":
            return null;
        case "perIsland":
            return "One per island.";
        case "largest":
            return "Only the island's largest view counts.";
        case "perPlayer": {
            const owned = ctx.player.some((b) => b.type === type && b.progress >= 1);
            return owned
                ? "Counts once per player: you have one already, another adds nothing."
                : "Counts once per player, however many you build.";
        }
    }
}

/**
 * @returns what the amounts of a building on the island depend on: its finished buildings, those of all the
 * player's islands, and the player's technologies
 */
export function effectContext(gameInfo: GameInfo, island: IslandInfo): EffectContext {
    const { playerId, islands, playerResources } = gameInfo.attributes;
    const own = islands.filter((i) => i.attributes.owner?.id === playerId);
    return {
        island: island.attributes.placedBuildings,
        player: own.flatMap((i) => i.attributes.placedBuildings),
        technologies: playerResources.technologies,
    };
}
