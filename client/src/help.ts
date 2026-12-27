import type { Screen } from "./gameContext.ts";
import { t } from "./i18n.ts";

/** A hint with a title over its text */
export interface TitledHelp {
    title: string;
    text: string;
}

/** The in-game help of the main screens (archive/com/Lang.hx MODULES, IGH_MODULES) */
export function screenHelp(screen: Screen): TitledHelp {
    return t(`help.screen.${screen}`, { returnObjects: true });
}

/** The in-game help of the island counters (archive/com/Lang.hx ISLAND_CARACS, IGH_ISLAND_CARACS) */
export function islandHelp(counter: "population" | "food" | "attack" | "defense"): TitledHelp {
    return t(`help.island.${counter}`, { returnObjects: true });
}

/** The in-game help of the island tabs (archive/com/Lang.hx TABS, IGH_TABS) */
export function tabHelp(tab: "activity" | "ship" | "queue"): TitledHelp {
    return t(`help.tab.${tab}`, { returnObjects: true });
}

/** The hints of the bottom bar (archive/com/Lang.hx DESC_MATERIAL, DESC_ETHER, CYCLE_REMAINING_TIME) */
export function barHelp(item: "units" | "settings" | "material" | "ether" | "cycle"): string {
    return t(`help.bar.${item}`);
}

/** The hints of a yard item's cross (archive/com/Lang.hx DELETE_YARD_SLOT, GET_BACK_RESSOURCES, SHIFT_DELETE_ALL) */
export function yardCancelHelp(): { title: string; refund: string; group: string } {
    return t("help.yardCancel", { returnObjects: true });
}

/** The fleet modes (archive/com/Lang.hx FLEET_ONE_WAY, FLEET_ROUND, FLEET_AUTO_DROP and their _DESC) */
export function fleetModeHelp(mode: "oneWay" | "round" | "autoDrop"): TitledHelp {
    return t(`help.fleetMode.${mode}`, { returnObjects: true });
}
