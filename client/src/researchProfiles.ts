/**
 * Research profiles: named orders of the technologies, kept in the browser per race, so they outlive a game
 * (`TecModel` in archive/com/Datas.hx, archive/client/jeu/src/inter/mod/Tec.hx saveModel and loadModel)
 */
import { MAX_PLAYER_NAME, MAX_RESEARCH_MODELS, Race, Technology } from "@skywar/common";

export interface ResearchProfile {
    name: string;
    /** The known technologies, then the queue, as when it was saved */
    technologies: Technology[];
}

export const MAX_PROFILES = MAX_RESEARCH_MODELS;
export const MAX_PROFILE_NAME = MAX_PLAYER_NAME;

const STORAGE_KEY = "skywar:research-profiles";

const TECHNOLOGIES = new Set<string>(Object.values(Technology));
const RACES: readonly string[] = Object.values(Race);

function isRace(value: string): value is Race {
    return RACES.includes(value);
}

type Stored = Partial<Record<Race, ResearchProfile[]>>;

/** @returns the profile, or null when it is not one: invalid entries are dropped */
function asProfile(value: unknown): ResearchProfile | null {
    if (typeof value !== "object" || value === null) return null;
    const { name, technologies } = value as Record<string, unknown>;
    if (typeof name !== "string" || !isProfileName(name) || !Array.isArray(technologies)) return null;
    const list = technologies.filter((t): t is Technology => typeof t === "string" && TECHNOLOGIES.has(t));
    return { name, technologies: list };
}

function loadAll(): Stored {
    let stored: unknown = null;
    try {
        stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    } catch (err) {
        console.warn("ignoring unreadable research profiles", err);
    }
    const all: Stored = {};
    if (typeof stored !== "object" || stored === null) return all;
    for (const [race, profiles] of Object.entries(stored)) {
        if (!isRace(race) || !Array.isArray(profiles)) continue;
        all[race] = profiles
            .map(asProfile)
            .filter((p): p is ResearchProfile => p !== null)
            .slice(0, MAX_PROFILES);
    }
    return all;
}

function saveAll(all: Stored) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
}

/** @returns whether a name can be given to a profile: 1 to 20 characters, spaces around left out */
export function isProfileName(name: string): boolean {
    const trimmed = name.trim();
    return trimmed.length > 0 && trimmed.length <= MAX_PROFILE_NAME;
}

/** @returns the profiles of a race, oldest first */
export function loadProfiles(race: Race): ResearchProfile[] {
    return loadAll()[race] ?? [];
}

/**
 * Save a profile, in place of the one of that name if there is one
 * @returns false when the name is invalid, or the race has as many profiles as it may
 */
export function saveProfile(race: Race, name: string, technologies: readonly Technology[]): boolean {
    if (!isProfileName(name)) return false;
    const profile = { name: name.trim(), technologies: [...technologies] };
    const all = loadAll();
    const profiles = all[race] ?? [];
    const index = profiles.findIndex((p) => p.name === profile.name);
    if (index >= 0) {
        profiles[index] = profile;
    } else {
        if (profiles.length >= MAX_PROFILES) return false;
        profiles.push(profile);
    }
    all[race] = profiles;
    saveAll(all);
    return true;
}

export function deleteProfile(race: Race, name: string) {
    const all = loadAll();
    all[race] = (all[race] ?? []).filter((p) => p.name !== name);
    saveAll(all);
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
