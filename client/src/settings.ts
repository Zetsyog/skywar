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

/**
 * The settings panel, by section (archive/com/Lang.hx PARAM_SECTION and PARAMS): each title and label is the
 * `settings.section` and `settings.setting` text of its key
 */
export const SETTING_SECTIONS: readonly { section: SettingSection; settings: readonly SettingKey[] }[] = [
    { section: "general", settings: ["inGameHelp"] },
    { section: "island", settings: ["fastLinks", "fastLinksOwnOnly", "technologyMask", "stackShips", "yardTotalTime"] },
    { section: "map", settings: ["islandInfoOnMap", "unitLifeOnMap"] },
    { section: "diplomacy", settings: ["chatTime", "chatName", "chatChannel"] },
    { section: "changes", settings: ["selectionOnTop", "showUnavailable"] },
];

export type SettingSection = "general" | "island" | "map" | "diplomacy" | "changes";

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
