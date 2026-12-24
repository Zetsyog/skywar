import type { Screen } from "./gameContext.ts";

/** A hint with a title over its text */
export interface TitledHelp {
    title: string;
    text: string;
}

/** The in-game help of the main screens (archive/com/Lang.hx MODULES, IGH_MODULES) */
export const SCREEN_HELP: Record<Screen, TitledHelp> = {
    map: { title: "Map", text: "See every island of the archipelago, send fleets and launch attacks." },
    isle: { title: "Island", text: "Go back to your island, build new buildings or units." },
    research: { title: "Inventions", text: "Arrange the order in which your technologies are researched." },
    chat: { title: "Diplomacy", text: "Get to know your opponents, or negotiate secret pacts with them." },
};

/** The in-game help of the island counters (archive/com/Lang.hx ISLAND_CARACS, IGH_ISLAND_CARACS) */
export const ISLAND_HELP = {
    population: {
        title: "Population",
        text: "The more inhabitants, the faster your buildings and units are built.",
    },
    food: { title: "Food", text: "Raise it to make your population grow." },
    attack: { title: "Attack", text: "The damage each inhabitant deals to enemy units during an attack." },
    defense: { title: "Defence", text: "Each point adds 10 life to every inhabitant." },
} as const satisfies Record<string, TitledHelp>;

/** The in-game help of the island tabs (archive/com/Lang.hx TABS, IGH_TABS) */
export const TAB_HELP = {
    activity: { title: "Events", text: "Keep up with what happened on this island lately." },
    ship: { title: "Unit construction", text: "Choose one or more units to build." },
    queue: { title: "Yard", text: "What is waiting to be built on this island." },
} as const satisfies Record<string, TitledHelp>;

/** The hints of the bottom bar (archive/com/Lang.hx DESC_MATERIAL, DESC_ETHER, CYCLE_REMAINING_TIME) */
export const BAR_HELP = {
    units: "Number of units",
    settings: "Settings",
    material: "Material",
    ether: "Ether",
    cycle: "Time left before the next cycle",
} as const;

/** The hints of a yard item's cross (archive/com/Lang.hx DELETE_YARD_SLOT, GET_BACK_RESSOURCES, SHIFT_DELETE_ALL) */
export const YARD_CANCEL_HELP = {
    title: "Cancel",
    refund: "Get back all the resources spent.",
    group: "Shift+click to cancel the whole group.",
} as const;

/** The fleet modes (archive/com/Lang.hx FLEET_ONE_WAY, FLEET_ROUND, FLEET_AUTO_DROP and their _DESC) */
export const FLEET_MODE_HELP = {
    oneWay: { title: "One way", text: "Your fleet goes to the island and comes back if the island is occupied." },
    round: {
        title: "Continuous attack",
        text: "Your fleet keeps going to the island as long as it is occupied.",
    },
    autoDrop: {
        title: "Automatic landing",
        text: "A unit of the fleet with colonisation lands on the destination island by itself, if nobody holds it.",
    },
} as const satisfies Record<string, TitledHelp>;
