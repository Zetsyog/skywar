import type { Screen } from "./gameContext.ts";

/** The in-game help of the main screens (archive/com/Lang.hx IGH_MODULES) */
export const SCREEN_HELP: Record<Screen, string> = {
    map: "See every island of the archipelago, send fleets and launch attacks.",
    isle: "Go back to your island, build new buildings or units.",
    research: "Arrange the order in which your technologies are researched.",
    chat: "Get to know your opponents, or negotiate secret pacts with them.",
};

/** The in-game help of the island counters (archive/com/Lang.hx ISLAND_CARACS, IGH_ISLAND_CARACS) */
export const ISLAND_HELP = {
    population: "Population: the more inhabitants, the faster your buildings and units are built.",
    food: "Food: raise it to make your population grow.",
    attack: "Attack: the damage each inhabitant deals to enemy units during an attack.",
    defense: "Defence: each point adds 10 life to every inhabitant.",
} as const;

/** The in-game help of the island tabs (archive/com/Lang.hx TABS, IGH_TABS) */
export const TAB_HELP = {
    activity: "Events: keep up with what happened on this island lately.",
    ship: "Units: choose one or more units to build.",
    queue: "Yard: what is waiting to be built on this island.",
} as const;
