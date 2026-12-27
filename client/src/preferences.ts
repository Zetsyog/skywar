/**
 * Where the settings and research profiles are kept: in the account when someone is logged in to the website,
 * else in this browser (the dev game, or a client on another server). On the account's first visit, it takes what
 * the browser kept.
 */
import type { PreferencesInfo, Race, ResearchProfile, ResearchProfiles } from "@skywar/common";
import { loadBrowserProfiles, saveBrowserProfiles } from "./researchProfiles.ts";
import { loadBrowserSettings, saveBrowserSettings, type Settings } from "./settings.ts";

export interface Preferences {
    settings: Settings;
    researchProfiles: ResearchProfiles;
}

/** Where the preferences are written */
export type PreferenceHome = "account" | "browser";

/** What changed in the preferences, to write it where they are kept */
export type PreferenceChange =
    | { kind: "settings" }
    | { kind: "saveProfile"; race: Race; profile: ResearchProfile }
    | { kind: "deleteProfile"; race: Race; name: string };

const BASE = "/api/me/preferences";

export function browserPreferences(): Preferences {
    return { settings: loadBrowserSettings(), researchProfiles: loadBrowserProfiles() };
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
    const response = await fetch(BASE + path, {
        method,
        credentials: "same-origin",
        ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`${method} ${BASE}${path}: ${response.status.toString()}`);
    return response;
}

async function readPreferences(response: Response): Promise<Preferences> {
    const { data } = (await response.json()) as { data: PreferencesInfo };
    return data.attributes;
}

/**
 * @returns the account's preferences, those of this browser imported first if the account has none; null when
 * nobody is logged in, or the account cannot be reached: the browser keeps them then
 */
export async function loadAccountPreferences(): Promise<Preferences | null> {
    try {
        const response = await fetch(BASE, { credentials: "same-origin" });
        if (!response.ok) return null;
        const { data } = (await response.json()) as { data: PreferencesInfo };
        if (data.meta.imported) return data.attributes;
        return await readPreferences(await send("POST", "/import", browserPreferences()));
    } catch (err) {
        console.warn("the account's preferences cannot be read", err);
        return null;
    }
}

/**
 * Write a change, `next` being the preferences once it is made
 * @rejects when the account refused it, or could not be reached
 */
export async function storePreferences(
    home: PreferenceHome,
    change: PreferenceChange,
    next: Preferences,
): Promise<void> {
    if (home === "browser") {
        if (change.kind === "settings") saveBrowserSettings(next.settings);
        else saveBrowserProfiles(next.researchProfiles);
        return;
    }
    switch (change.kind) {
        case "settings":
            await send("PUT", "/settings", next.settings);
            break;
        case "saveProfile":
            await send("PUT", profilePath(change.race, change.profile.name), {
                technologies: change.profile.technologies,
            });
            break;
        case "deleteProfile":
            await send("DELETE", profilePath(change.race, change.name));
            break;
    }
}

function profilePath(race: Race, name: string): string {
    return `/research-profiles/${race}/${encodeURIComponent(name)}`;
}
