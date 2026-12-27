/**
 * Research profiles: named orders of the technologies, kept per race in the account (or, without one, in the
 * browser), so they outlive a game (`TecModel` in archive/com/Datas.hx, archive/client/jeu/src/inter/mod/Tec.hx
 * saveModel and loadModel)
 */
import {
    MAX_RESEARCH_PROFILE_NAME,
    MAX_RESEARCH_PROFILES,
    Race,
    type ResearchProfile,
    type ResearchProfiles,
    Technology,
} from "@skywar/common";

export type { ResearchProfile, ResearchProfiles };

export const MAX_PROFILES = MAX_RESEARCH_PROFILES;
export const MAX_PROFILE_NAME = MAX_RESEARCH_PROFILE_NAME;

const STORAGE_KEY = "skywar:research-profiles";

const TECHNOLOGIES = new Set<string>(Object.values(Technology));
const RACES: readonly string[] = Object.values(Race);

function isRace(value: string): value is Race {
    return RACES.includes(value);
}

/** @returns the profile, or null when it is not one: invalid entries are dropped */
function asProfile(value: unknown): ResearchProfile | null {
    if (typeof value !== "object" || value === null) return null;
    const { name, technologies } = value as Record<string, unknown>;
    if (typeof name !== "string" || !isProfileName(name) || !Array.isArray(technologies)) return null;
    const list = technologies.filter((t): t is Technology => typeof t === "string" && TECHNOLOGIES.has(t));
    return { name: name.trim(), technologies: [...new Set(list)] };
}

/** @returns the profiles this browser kept: invalid ones, and those of a name already seen, are dropped */
export function loadBrowserProfiles(): ResearchProfiles {
    let stored: unknown = null;
    try {
        stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    } catch (err) {
        console.warn("ignoring unreadable research profiles", err);
    }
    const all: ResearchProfiles = {};
    if (typeof stored !== "object" || stored === null) return all;
    for (const [race, profiles] of Object.entries(stored)) {
        if (!isRace(race) || !Array.isArray(profiles)) continue;
        all[race] = profiles
            .map(asProfile)
            .filter((p, i, list): p is ResearchProfile => p !== null && list.findIndex((q) => q?.name === p.name) === i)
            .slice(0, MAX_PROFILES);
    }
    return all;
}

export function saveBrowserProfiles(all: ResearchProfiles) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

/** @returns whether a name can be given to a profile: 1 to 20 characters, spaces around left out */
export function isProfileName(name: string): boolean {
    const trimmed = name.trim();
    return trimmed.length > 0 && trimmed.length <= MAX_PROFILE_NAME;
}

/** @returns the profiles of a race, oldest first */
export function profilesOf(all: ResearchProfiles, race: Race): ResearchProfile[] {
    return all[race] ?? [];
}

/**
 * @returns the profiles with one saved, in place of the one of that name if there is one; null when the name is
 * invalid, or the race has as many profiles as it may
 */
export function withProfile(
    all: ResearchProfiles,
    race: Race,
    name: string,
    technologies: readonly Technology[],
): ResearchProfiles | null {
    if (!isProfileName(name)) return null;
    const profile = { name: name.trim(), technologies: [...new Set(technologies)] };
    const profiles = [...profilesOf(all, race)];
    const index = profiles.findIndex((p) => p.name === profile.name);
    if (index >= 0) {
        profiles[index] = profile;
    } else {
        if (profiles.length >= MAX_PROFILES) return null;
        profiles.push(profile);
    }
    return { ...all, [race]: profiles };
}

/** @returns the profiles without the race's one of that name */
export function withoutProfile(all: ResearchProfiles, race: Race, name: string): ResearchProfiles {
    return { ...all, [race]: profilesOf(all, race).filter((p) => p.name !== name) };
}

/**
 * @returns the research queue once the profile is loaded: its technologies still in the queue, in its order, then
 * the rest of the queue as it was, so that nothing is dropped from the queue
 */
export function queueFromProfile(profile: ResearchProfile, queue: readonly Technology[]): Technology[] {
    const queued = new Set(queue);
    const first = profile.technologies.filter((t, i, all) => queued.has(t) && all.indexOf(t) === i);
    const chosen = new Set(first);
    return [...first, ...queue.filter((t) => !chosen.has(t))];
}
