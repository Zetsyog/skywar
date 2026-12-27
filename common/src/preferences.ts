import type { ResourceObject } from "ts-json-api";
import { z } from "zod";
import { Race, Technology } from "./data.ts";
import { MAX_PLAYER_NAME } from "./requests.ts";
import { MAX_RESEARCH_MODELS } from "./rules/technologies.ts";

/**
 * Display settings of the game client, kept in the account (archive/client/jeu/src/Param.hx and `_ParamFlag` in
 * archive/com/Datas.hx)
 */
export interface ClientSettings {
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

export type ClientSettingKey = keyof ClientSettings;

/** archive/client/jeu/src/Param.hx initParams */
export const DEFAULT_CLIENT_SETTINGS: ClientSettings = {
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
 * The settings as sent and stored: each known flag may be left out (it takes its default), any other key is dropped
 */
export const ClientSettingsSchema = z.object(
    Object.fromEntries(Object.keys(DEFAULT_CLIENT_SETTINGS).map((key) => [key, z.boolean().optional()])) as Record<
        ClientSettingKey,
        z.ZodOptional<z.ZodBoolean>
    >,
);

export type StoredClientSettings = z.infer<typeof ClientSettingsSchema>;

/** @returns the settings, each missing flag at its default */
export function withDefaultSettings(stored: StoredClientSettings): ClientSettings {
    const settings = { ...DEFAULT_CLIENT_SETTINGS };
    for (const key of Object.keys(DEFAULT_CLIENT_SETTINGS) as ClientSettingKey[]) {
        const value = stored[key];
        if (value !== undefined) settings[key] = value;
    }
    return settings;
}

/** Most research profiles per race, as the original's research models */
export const MAX_RESEARCH_PROFILES = MAX_RESEARCH_MODELS;
/** Longest name of a research profile */
export const MAX_RESEARCH_PROFILE_NAME = MAX_PLAYER_NAME;

export const ResearchProfileNameSchema = z.string().trim().min(1).max(MAX_RESEARCH_PROFILE_NAME);

const TechnologyListSchema = z.array(z.enum(Technology)).max(Object.keys(Technology).length);

/**
 * A research profile: a named order of the technologies (`TecModel` in archive/com/Datas.hx), the known ones then
 * the queue, as when it was saved
 */
export const ResearchProfileSchema = z.object({ name: ResearchProfileNameSchema, technologies: TechnologyListSchema });

export type ResearchProfile = z.infer<typeof ResearchProfileSchema>;

/** The research profiles of an account, per race, oldest first */
export const ResearchProfilesSchema = z.partialRecord(
    z.enum(Race),
    z
        .array(ResearchProfileSchema)
        .max(MAX_RESEARCH_PROFILES)
        .refine((profiles) => new Set(profiles.map((p) => p.name)).size === profiles.length, "Names must differ"),
);

export type ResearchProfiles = z.infer<typeof ResearchProfilesSchema>;

/** Body of POST /me/preferences/import: what the browser kept before the account did */
export const ImportPreferencesRequestSchema = z.object({
    settings: ClientSettingsSchema,
    researchProfiles: ResearchProfilesSchema,
});

export type ImportPreferencesRequest = z.infer<typeof ImportPreferencesRequestSchema>;

/** Body of PUT /me/preferences/research-profiles/:race/:name */
export const SaveResearchProfileRequestSchema = z.object({ technologies: TechnologyListSchema });

export type SaveResearchProfileRequest = z.infer<typeof SaveResearchProfileRequestSchema>;

/** GET /me/preferences: the game client's settings and research profiles of the account */
export interface PreferencesInfo extends ResourceObject {
    type: "preferences";
    id: "preferences";
    meta: {
        /** False until the account stores any: the client then imports what the browser has */
        imported: boolean;
    };
    attributes: {
        /** Every flag, the missing ones at their default */
        settings: ClientSettings;
        researchProfiles: ResearchProfiles;
    };
}
