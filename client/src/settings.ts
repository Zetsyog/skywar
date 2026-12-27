/**
 * Display settings of the player, kept in the account, or without one in the browser
 * (archive/client/jeu/src/Param.hx and `_ParamFlag` in archive/com/Datas.hx)
 */
import { type ClientSettingKey, type ClientSettings, DEFAULT_CLIENT_SETTINGS } from "@skywar/common";

export type Settings = ClientSettings;

export type SettingKey = ClientSettingKey;

/** archive/client/jeu/src/Param.hx initParams */
export const DEFAULT_SETTINGS: Settings = DEFAULT_CLIENT_SETTINGS;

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
 * @returns the settings this browser kept; missing or invalid values take their default
 */
export function loadBrowserSettings(): Settings {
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

export function saveBrowserSettings(settings: Settings) {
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
