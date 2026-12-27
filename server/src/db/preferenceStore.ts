import {
    MAX_RESEARCH_PROFILES,
    type Race,
    type ResearchProfiles,
    type StoredClientSettings,
    type Technology,
} from "@skywar/common";
import type { Db, Queryable } from "./db.ts";

/** The game client's settings and research profiles of an account */
export interface Preferences {
    settings: StoredClientSettings;
    researchProfiles: ResearchProfiles;
}

interface PreferenceRow {
    settings: StoredClientSettings;
    research_profiles: ResearchProfiles;
}

function toPreferences(row: PreferenceRow): Preferences {
    return { settings: row.settings, researchProfiles: row.research_profiles };
}

/**
 * The preferences of the accounts (`account_preferences`). An account has no row until it stores any: the first
 * write, an import or not, makes it.
 */
export class PreferenceStore {
    constructor(private readonly db: Db) {}

    /** @returns the account's preferences, or null when it never stored any */
    async get(accountId: number): Promise<Preferences | null> {
        const [row] = await this.db.query<PreferenceRow>(
            "SELECT settings, research_profiles FROM account_preferences WHERE account_id = $1",
            [accountId],
        );
        return row ? toPreferences(row) : null;
    }

    /**
     * Store the preferences, unless the account has some already
     * @returns the account's preferences once done: those given, or those it had
     */
    async importOnce(accountId: number, preferences: Preferences): Promise<Preferences> {
        await this.db.query(
            `INSERT INTO account_preferences (account_id, settings, research_profiles) VALUES ($1, $2, $3)
             ON CONFLICT (account_id) DO NOTHING`,
            [accountId, JSON.stringify(preferences.settings), JSON.stringify(preferences.researchProfiles)],
        );
        const stored = await this.get(accountId);
        if (!stored) throw new Error(`account ${accountId.toString()} has no preferences after an import`);
        return stored;
    }

    async setSettings(accountId: number, settings: StoredClientSettings): Promise<void> {
        await this.db.query(
            `INSERT INTO account_preferences (account_id, settings, research_profiles) VALUES ($1, $2, '{}')
             ON CONFLICT (account_id) DO UPDATE SET settings = EXCLUDED.settings, updated_at = now()`,
            [accountId, JSON.stringify(settings)],
        );
    }

    /**
     * Save a profile of the race, in place of the one of that name if there is one
     * @returns false when the race has as many profiles as it may, and none of that name
     */
    async saveProfile(
        accountId: number,
        race: Race,
        name: string,
        technologies: readonly Technology[],
    ): Promise<boolean> {
        return this.db.transaction(async (tx) => {
            const all = await this.lockProfiles(tx, accountId);
            const profiles = [...(all[race] ?? [])];
            const profile = { name, technologies: [...technologies] };
            const index = profiles.findIndex((p) => p.name === name);
            if (index >= 0) {
                profiles[index] = profile;
            } else {
                if (profiles.length >= MAX_RESEARCH_PROFILES) return false;
                profiles.push(profile);
            }
            await this.writeProfiles(tx, accountId, { ...all, [race]: profiles });
            return true;
        });
    }

    /** @returns false when the race has no profile of that name */
    async deleteProfile(accountId: number, race: Race, name: string): Promise<boolean> {
        return this.db.transaction(async (tx) => {
            const all = await this.lockProfiles(tx, accountId);
            const profiles = all[race] ?? [];
            const left = profiles.filter((p) => p.name !== name);
            if (left.length === profiles.length) return false;
            await this.writeProfiles(tx, accountId, { ...all, [race]: left });
            return true;
        });
    }

    /** @returns the account's profiles, its row locked until the transaction ends, made if it had none */
    private async lockProfiles(tx: Queryable, accountId: number): Promise<ResearchProfiles> {
        await tx.query(
            `INSERT INTO account_preferences (account_id, settings, research_profiles) VALUES ($1, '{}', '{}')
             ON CONFLICT (account_id) DO NOTHING`,
            [accountId],
        );
        const [row] = await tx.query<Pick<PreferenceRow, "research_profiles">>(
            "SELECT research_profiles FROM account_preferences WHERE account_id = $1 FOR UPDATE",
            [accountId],
        );
        return row?.research_profiles ?? {};
    }

    private async writeProfiles(tx: Queryable, accountId: number, profiles: ResearchProfiles): Promise<void> {
        await tx.query(
            "UPDATE account_preferences SET research_profiles = $2, updated_at = now() WHERE account_id = $1",
            [accountId, JSON.stringify(profiles)],
        );
    }
}
