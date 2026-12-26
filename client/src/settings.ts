/**
 * Display settings of the player, kept in the browser
 * (archive/client/jeu/src/Param.hx and `_ParamFlag` in archive/com/Datas.hx)
 */
export interface Settings {
    /** Hints on the screens' controls (`PAR_IN_GAME_HELP`) */
    inGameHelp: boolean;
    /** Arrows to the islands nearby on the island screen (`PAR_FAST_LINK`) */
    fastLinks: boolean;
    /** Those arrows only for the player's own islands (`PAR_FAST_LINK_SELF`) */
    fastLinksOwnOnly: boolean;
    /** Leave the buildings and ships of unknown technologies out of the build menus (`PAR_TECHNO_MASK`) */
    technologyMask: boolean;
    /** Show consecutive queued ships of the same type as one line of the yard (`PAR_STACK_SHIP`) */
    stackShips: boolean;
    /** The time until the whole yard is done (`PAR_DISPLAY_YARD_TOTAL_TIME`) */
    yardTotalTime: boolean;
    /** Island names on the map (`PAR_DISPLAY_ISLAND_INFO`) */
    islandInfoOnMap: boolean;
    /** Life bars under the ships on the map (`PAR_DISPLAY_UNIT_LIFE`) */
    unitLifeOnMap: boolean;
    /** The time of each chat message (`PAR_CHAT_TIME`) */
    chatTime: boolean;
    /** The sender's name before each chat message (`PAR_CHAT_PSEUDO`) */
    chatName: boolean;
    /** Who reads each chat message, as a coloured bar per player (`PAR_CHAT_CANAL`) */
    chatChannel: boolean;

    // Changes from the original: off by default, so the client behaves as the original unless asked
    // (docs/CONVENTIONS.md, Client)

    /** Draw the tile selection over the buildings, where the original lets those in front hide it */
    selectionOnTop: boolean;
    /** List, greyed, the constructions whose building is missing, which the original leaves out of the build menus */
    showUnavailable: boolean;
}

export type SettingKey = keyof Settings;

/** archive/client/jeu/src/Param.hx initParams */
export const DEFAULT_SETTINGS: Settings = {
    inGameHelp: true,
    fastLinks: false,
    fastLinksOwnOnly: false,
    technologyMask: true,
    stackShips: true,
    yardTotalTime: false,
    islandInfoOnMap: true,
    unitLifeOnMap: false,
    chatTime: true,
    chatName: true,
    chatChannel: true,
    selectionOnTop: false,
    showUnavailable: false,
};

/** The settings panel, by section (archive/com/Lang.hx PARAM_SECTION and PARAMS) */
export const SETTING_SECTIONS: readonly { title: string; settings: readonly { key: SettingKey; label: string }[] }[] = [
    { title: "General", settings: [{ key: "inGameHelp", label: "Show the in-game help" }] },
    {
        title: "Island",
        settings: [
            { key: "fastLinks", label: "Show quick links to the islands nearby" },
            { key: "fastLinksOwnOnly", label: "Quick links to my own islands only" },
            { key: "technologyMask", label: "Hide the buildings and units of unknown technologies" },
            { key: "stackShips", label: "Stack the units in the yard" },
            { key: "yardTotalTime", label: "Show the total time of the yard" },
        ],
    },
    {
        title: "Map",
        settings: [
            { key: "islandInfoOnMap", label: "Show the island names on the map" },
            { key: "unitLifeOnMap", label: "Show the life of the units on the map" },
        ],
    },
    {
        title: "Diplomacy",
        settings: [
            { key: "chatTime", label: "Show the time of the messages" },
            { key: "chatName", label: "Show the name of the sender" },
            { key: "chatChannel", label: "Show who reads the messages" },
        ],
    },
    {
        title: "Changes from the original",
        settings: [
            { key: "selectionOnTop", label: "Show the selected tile over the buildings" },
            { key: "showUnavailable", label: "Show the buildings and units whose building is missing" },
        ],
    },
];

const STORAGE_KEY = "skywar:settings";

/**
 * @returns the stored settings; missing or invalid values take their default
 */
export function loadSettings(): Settings {
    let stored: unknown = null;
    try {
        stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    } catch (err) {
        console.warn("ignoring unreadable settings", err);
    }
    const settings = { ...DEFAULT_SETTINGS };
    if (typeof stored !== "object" || stored === null) return settings;
    for (const [key, value] of Object.entries(stored)) {
        if (isSettingKey(key) && typeof value === "boolean") settings[key] = value;
    }
    return settings;
}

function isSettingKey(key: string): key is SettingKey {
    return Object.hasOwn(DEFAULT_SETTINGS, key);
}

export function saveSettings(settings: Settings) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

/**
 * @returns the settings with one flag changed, and the flags tied to it
 * (archive/client/jeu/src/Param.hx toggleFlag)
 */
export function withSetting(settings: Settings, key: SettingKey, value: boolean): Settings {
    const changed = { ...settings, [key]: value };
    if (key === "fastLinks" && !value) changed.fastLinksOwnOnly = false;
    if (key === "fastLinksOwnOnly" && value) changed.fastLinks = true;
    return changed;
}
