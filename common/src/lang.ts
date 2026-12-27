import i18next from "i18next";
import {
    type BuildingCategory,
    type BuildingType,
    isBuildingType,
    ShipCapacityType,
    type ShipStatus,
    type ShipType,
    type Technology,
    type ShipCapacity,
} from "./data.ts";
import "./i18n/index.ts";
import type { ConstructionText, TechnologyText } from "./i18n/texts.ts";

/**
 * The game's own texts in the player's language: the `game` namespace of the translations (i18n/en/game.ts),
 * read by the type or enum they are about
 */

/** @returns the text at the key of the game namespace, in the language shown or the fallback; undefined if none */
function gameText(key: string): string | undefined {
    for (const lng of [...i18next.languages, "en"]) {
        const value: unknown = i18next.getResource(lng, "game", key);
        if (typeof value === "string") return value;
    }
    return undefined;
}

/** @returns the text at the key of the game namespace, or the key when there is none, as i18next does */
function requiredText(key: string): string {
    return gameText(key) ?? key;
}

/** @returns the name, description and flavour at the key, or undefined when it has no name */
function constructionText(key: string): ConstructionText | undefined {
    const name = gameText(`${key}.name`);
    if (name === undefined) return undefined;
    const flavour = gameText(`${key}.flavour`);
    return { name, description: gameText(`${key}.description`) ?? "", ...(flavour !== undefined && { flavour }) };
}

/** @returns the name, description and flavour text of a building, or undefined when it has none yet (Race1) */
export function buildingText(type: BuildingType): ConstructionText | undefined {
    return constructionText(`building.${type}`);
}

/** @returns the name of a ship, or undefined when it has none yet (Race1) */
export function shipName(type: ShipType): string | undefined {
    return gameText(`ship.${type}`);
}

/**
 * @returns the display name of a building or ship (its type when it has no text yet)
 */
export function constructionName(type: BuildingType | ShipType): string {
    return (isBuildingType(type) ? buildingText(type)?.name : shipName(type)) ?? type;
}

/** Capacities shown with their number (archive/com/Lang.hx getShipCapacity) */
const NUMBERED_CAPACITIES: ReadonlySet<ShipCapacityType> = new Set([
    ShipCapacityType.RAID,
    ShipCapacityType.BOMB,
    ShipCapacityType.MULTI,
    ShipCapacityType.FLEET_TARGET,
]);

/**
 * @returns the name of a capacity, with its number when it has one: "Bomber(20)"
 */
export function shipCapacityText(capacity: ShipCapacity): string {
    const name = requiredText(`capacity.${capacity.kind.toString()}`);
    if (!NUMBERED_CAPACITIES.has(capacity.kind)) return name;
    return i18next.t("capacityWithNumber", { ns: "game", name, n: capacity.n });
}

/** @returns the name and effect of a lasting status of a unit */
export function shipStatusText(status: ShipStatus): ConstructionText {
    return {
        name: requiredText(`shipStatus.${status}.name`),
        description: requiredText(`shipStatus.${status}.description`),
    };
}

/** @returns what a building category targets, and its short name for the target priorities of a fleet */
export function buildingCategoryText(category: BuildingCategory): ConstructionText {
    const key = `buildingCategory.${category.toString()}`;
    return { name: requiredText(`${key}.name`), description: requiredText(`${key}.description`) };
}

/** @returns the name, effect and story of a technology */
export function technologyText(type: Technology): TechnologyText {
    const key = `technology.${type}`;
    return {
        name: requiredText(`${key}.name`),
        description: requiredText(`${key}.description`),
        story: requiredText(`${key}.story`),
    };
}

/**
 * @returns the display name of a technology
 */
export function technologyName(type: Technology): string {
    return technologyText(type).name;
}
