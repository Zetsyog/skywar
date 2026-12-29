import { constructionName, getBuildingDef, technologyName, Tile, type BuildingType, type Lack } from "@skywar/common";
import { t } from "./i18n.ts";

/**
 * @returns the sentence shown to the player for a reason a construction cannot be ordered, or cannot start yet
 */
export function lackText(lack: Lack): string {
    switch (lack.kind) {
        case "building":
            return t("lack.building", { building: constructionName(lack.building) });
        case "technology":
            return t("lack.technology", { technology: technologyName(lack.technology) });
        case "resources": {
            const parts = [];
            if (lack.missing.material > 0) parts.push(t("lack.material", { count: lack.missing.material }));
            if (lack.missing.ether > 0) parts.push(t("lack.ether", { count: lack.missing.ether }));
            const [first = "", second] = parts;
            return t("lack.missing", { resources: second === undefined ? first : t("lack.and", { first, second }) });
        }
        case "unique":
            return t("lack.unique");
        case "yardFull":
            return t("lack.yardFull");
        case "unitLimit":
            return t("lack.unitLimit");
        case "population":
            return t("lack.population");
    }
}

/**
 * Why a building cannot stand on a tile because of a geyser, for the build menu.
 * Display only: the server checks it again (`SLOT_NOT_ETHER`, `Lang.LACK_GEYSER`).
 */
export function geyserLacks(type: BuildingType, tile: Tile): string[] {
    const needsGeyser = getBuildingDef(type)?.requiresEtherSource ?? false;
    if (needsGeyser && tile !== Tile.ETHER) return [t("lack.needsGeyser")];
    if (!needsGeyser && tile === Tile.ETHER) return [t("lack.notOnGeyser")];
    return [];
}
