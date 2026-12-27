import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Race, ResearchProfiles, Technology } from "@skywar/common";
import {
    browserPreferences,
    loadAccountPreferences,
    type PreferenceChange,
    type PreferenceHome,
    type Preferences,
    storePreferences,
} from "../preferences.ts";
import { profilesOf, withoutProfile, withProfile } from "../researchProfiles.ts";
import { type SettingKey, type Settings, withSetting } from "../settings.ts";

export interface PreferencesState {
    settings: Settings;
    changeSetting: (key: SettingKey, value: boolean) => void;
    researchProfiles: ResearchProfiles;
    /** @returns false when the name is invalid, or the race has as many profiles as it may */
    saveResearchProfile: (race: Race, name: string, technologies: readonly Technology[]) => boolean;
    deleteResearchProfile: (race: Race, name: string) => void;
}

/**
 * The settings and research profiles: those of this browser at first, then the account's once they come. A change
 * shows at once, and is written where they are kept; `notify` tells the player when the account refused it.
 */
export function usePreferences(notify: (message: string) => void): PreferencesState {
    const { t } = useTranslation("client");
    const [preferences, setPreferences] = useState<Preferences>(browserPreferences);
    // The latest preferences, so that two changes in a row both apply, and where they go
    const current = useRef(preferences);
    const home = useRef<PreferenceHome>("browser");

    useEffect(() => {
        let cancelled = false;
        void loadAccountPreferences().then((loaded) => {
            if (cancelled || !loaded) return;
            home.current = "account";
            current.current = loaded;
            setPreferences(loaded);
        });
        return () => {
            cancelled = true;
        };
    }, []);

    const apply = useCallback(
        (change: PreferenceChange, next: Preferences) => {
            current.current = next;
            setPreferences(next);
            storePreferences(home.current, change, next).catch((err: unknown) => {
                console.warn("preferences not saved", err);
                notify(t("app.preferencesNotSaved"));
            });
        },
        [notify, t],
    );

    const changeSetting = useCallback(
        (key: SettingKey, value: boolean) => {
            const settings = withSetting(current.current.settings, key, value);
            apply({ kind: "settings" }, { ...current.current, settings });
        },
        [apply],
    );

    const saveResearchProfile = useCallback(
        (race: Race, name: string, technologies: readonly Technology[]) => {
            const researchProfiles = withProfile(current.current.researchProfiles, race, name, technologies);
            if (!researchProfiles) return false;
            const profile = profilesOf(researchProfiles, race).find((p) => p.name === name.trim());
            if (!profile) return false;
            apply({ kind: "saveProfile", race, profile }, { ...current.current, researchProfiles });
            return true;
        },
        [apply],
    );

    const deleteResearchProfile = useCallback(
        (race: Race, name: string) => {
            const researchProfiles = withoutProfile(current.current.researchProfiles, race, name);
            apply({ kind: "deleteProfile", race, name }, { ...current.current, researchProfiles });
        },
        [apply],
    );

    return useMemo(
        () => ({
            settings: preferences.settings,
            changeSetting,
            researchProfiles: preferences.researchProfiles,
            saveResearchProfile,
            deleteResearchProfile,
        }),
        [preferences, changeSetting, saveResearchProfile, deleteResearchProfile],
    );
}
