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
import { t } from "./i18n.ts";

/** @returns the amount with its sign; the research bonus as a percentage */
export function formatAmount(stat: EffectStat, amount: number): string {
    const value = stat === "research" ? `${Math.round(amount * 100).toString()}%` : amount.toString();
    return amount < 0 ? value : `+${value}`;
}

/** @returns "+6 food" */
export function effectTotal(effect: BuildingEffect): string {
    return t("effect.total", {
        amount: formatAmount(effect.stat, effect.total),
        stat: t(`effect.stat.${effect.stat}`),
    });
}

/** @returns what a part comes from: "base", a technology, or the buildings it counts ("3 Fields") */
export function sourceName(source: EffectSource): string {
    switch (source.kind) {
        case "base":
            return t("effect.base");
        case "technology":
            return technologyName(source.technology);
        case "buildings": {
            const name = constructionName(source.building);
            return source.count === 1 ? name : t("effect.buildings", { count: source.count, building: name });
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
            return t("effect.perIsland");
        case "largest":
            return t("effect.largest");
        case "perPlayer": {
            const owned = ctx.player.some((b) => b.type === type && b.progress >= 1);
            return owned ? t("effect.perPlayerOwned") : t("effect.perPlayer");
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
