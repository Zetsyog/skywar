import { constructionName, getBuildingDef, Tile, type BuildingType, type Lack } from "@skywar/common";

/**
 * @returns the sentence shown to the player for a reason a construction cannot be ordered
 */
export function lackText(lack: Lack): string {
    switch (lack.kind) {
        case "building":
            return `Needs a ${constructionName(lack.building)}`;
        case "technology":
            return `Needs the ${lack.technology.replaceAll("_", " ")} technology`;
        case "resources": {
            const parts = [];
            if (lack.missing.material > 0) parts.push(`${lack.missing.material} material`);
            if (lack.missing.ether > 0) parts.push(`${lack.missing.ether} ether`);
            return `Missing ${parts.join(" and ")}`;
        }
        case "unique":
            return "Already built";
        case "unitLimit":
            return "Unit limit reached";
        case "population":
            return "Not enough population";
    }
}

/**
 * Why a building cannot stand on a tile because of a geyser, for the build menu.
 * Display only: the server checks it again (`SLOT_NOT_ETHER`, `Lang.LACK_GEYSER`).
 */
export function geyserLacks(type: BuildingType, tile: Tile): string[] {
    const needsGeyser = getBuildingDef(type)?.requiresEtherSource ?? false;
    if (needsGeyser && tile !== Tile.ETHER) return ["Must stand on an ether geyser"];
    if (!needsGeyser && tile === Tile.ETHER) return ["Cannot be built on an ether geyser"];
    return [];
}
