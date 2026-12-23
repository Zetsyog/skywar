import { BuildingCategory, BuildingType, isBuildingType, ShipType } from "./data.ts";

/** Names given to generated islands, from the original game */
export const ISLAND_NAMES: readonly string[] = [
    "Ile du Sucre",
    "Ile de la Félicité",
    "Ile Bleue",
    "Ile de Monsegor",
    "Ile du Billot",
    "Ile Oubliée",
    "Ile de Sole",
    "Ile aux Mangues",
    "Ile du Buselier",
    "Ile Sanctive",
    "Ile Alizée",
    "Ile de Grive",
    "Ile de Poque",
    "Ile de Caushmesh",
    "Ile du Comte d'If",
    "Ile Morte",
    "Ile du Muguet",
    "Ile Doctevine",
    "Ile de Forcether",
    "Ile d'Archibald",
    "Îlot des Damnés",
    "Ile Francis",
    "Ile de Crèche",
    "Ile Yogurtine",
];

/** Name and in-game description of a construction */
export interface ConstructionText {
    name: string;
    description: string;
}

/**
 * Race0 building names and descriptions, translated from `Lang.BUILDING` and `Lang.IGH_BUILDING` in
 * archive/com/Lang.hx. The numbers are the original's, even where its tables differ (Canon).
 * TODO(phase-7): Race1
 */
export const BUILDING_TEXTS: Readonly<Partial<Record<BuildingType, ConstructionText>>> = {
    [BuildingType.TOWNHALL]: {
        name: "Palace",
        description: "The main building of your civilisation. Gives 5 food and 7 material per cycle.",
    },
    [BuildingType.QUARRY]: { name: "Quarry", description: "Produces 4 material every cycle." },
    [BuildingType.FIELD]: { name: "Field", description: "Gives 2 food." },
    [BuildingType.WEAVER]: {
        name: "Weaver",
        description: "Allows Drakkars (1/2), Balloons, Bombers, Mires and Atlases (1/2).",
    },
    [BuildingType.WORKSHOP]: {
        name: "Workshop",
        description: "Allows Apicopters, Drakkars (1/2) and Harpies (1/2).",
    },
    [BuildingType.PUMP]: { name: "Pump", description: "Produces 1 ether every cycle. Stands on an ether geyser." },
    [BuildingType.BARRACKS]: {
        name: "Barracks",
        description: "Island attack +1, unit limit +2. Allows Harpies (1/2) and Condors (1/2).",
    },
    [BuildingType.WATCH_TOWER]: {
        name: "Watch tower",
        description: "Friendly fleets travelling to this island are 30% faster.",
    },
    [BuildingType.SCHOOL]: { name: "School", description: "Research time −25% (does not stack)." },
    [BuildingType.UNIVERSITY]: { name: "University", description: "Research time −40% (does not stack)." },
    [BuildingType.LABORATORY]: { name: "Laboratory", description: "Research time −10% (stacks)." },
    [BuildingType.FARM]: { name: "Farm", description: "Gives 3 food." },
    [BuildingType.WINDMILL]: { name: "Windmill", description: "Each Field gives 2 more food." },
    [BuildingType.CANON]: { name: "Canon", description: "Deals 15 damage during air attacks." },
    [BuildingType.FIRE_STATION]: {
        name: "Fire station",
        description: "Repairs 1 structure point of each of your buildings every cycle.",
    },
    [BuildingType.FACTORY]: {
        name: "Factory",
        description: "Allows Condors (1/2), Atlases (1/2) and Ghosts. Ships take 10% less time to build.",
    },
    [BuildingType.YELLER]: { name: "Yeller", description: "Deals 35 damage during air attacks." },
    [BuildingType.ARCHIMORTAR]: {
        name: "Archimortar",
        description: "Deals 30 damage per cycle to the nearest enemy island (range 300).",
    },
    [BuildingType.FOUNDRY]: {
        name: "Foundry",
        description: "Produces 2 material every cycle. Stands on an ether geyser.",
    },
    [BuildingType.BUNKER]: { name: "Bunker", description: "Island defence +3." },
    [BuildingType.ARCHITECT]: {
        name: "Architect",
        description: "Buildings take 30% less time to build, ships 20% less.",
    },
    [BuildingType.FORT]: {
        name: "Fort",
        description: "Island defence +4. Deals 60 damage during air attacks.",
    },
};

/**
 * Race0 ship names, translated from `Lang.SHIP` in archive/com/Lang.hx
 * TODO(phase-7): Race1
 */
export const SHIP_NAMES: Readonly<Partial<Record<ShipType, string>>> = {
    [ShipType.APICOPTER]: "Apicopter",
    [ShipType.DRAKKAR]: "Drakkar",
    [ShipType.BALLOON]: "Balloon",
    [ShipType.BOMBER]: "Bomber",
    [ShipType.HARPIE]: "Harpie",
    [ShipType.MIRE]: "Mire",
    [ShipType.CONDOR]: "Condor",
    [ShipType.ATLAS]: "Atlas",
    [ShipType.GHOST]: "Ghost",
    [ShipType.GAIA]: "Gaia",
};

/**
 * @returns the display name of a building or ship (its type when it has no text yet)
 */
export function constructionName(type: BuildingType | ShipType): string {
    return (isBuildingType(type) ? BUILDING_TEXTS[type]?.name : SHIP_NAMES[type]) ?? type;
}

/**
 * What each building category targets, translated from `Lang.BUILDING_TYPE_DESC` in archive/com/Lang.hx,
 * with a short name for the target priorities of a fleet
 */
export const BUILDING_CATEGORY_TEXTS: Readonly<Record<BuildingCategory, ConstructionText>> = {
    [BuildingCategory.RESOURCE]: {
        name: "Resources",
        description: "the buildings that produce material and ether",
    },
    [BuildingCategory.FOOD]: { name: "Food", description: "the buildings that produce food" },
    [BuildingCategory.CONSTRUCTION]: {
        name: "Construction",
        description: "the buildings used to build units",
    },
    [BuildingCategory.TECHNO]: { name: "Research", description: "the buildings that speed up research" },
    [BuildingCategory.DEFENSE]: {
        name: "Defence",
        description: "the offensive buildings, and the buildings that add to the island's attack or defence",
    },
    [BuildingCategory.POPULATION]: { name: "Population", description: "the island's inhabitants" },
    [BuildingCategory.MAIN]: { name: "Townhall", description: "the seat of the enemy commander" },
    [BuildingCategory.SPECIAL]: {
        name: "Special",
        description: "the repair buildings, and the buildings that give particular bonuses",
    },
};
