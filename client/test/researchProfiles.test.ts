import { afterEach, describe, expect, it } from "vitest";
import { Race, type ResearchProfiles, Technology } from "@skywar/common";
import {
    loadBrowserProfiles,
    MAX_PROFILES,
    profilesOf,
    queueFromProfile,
    saveBrowserProfiles,
    withoutProfile,
    withProfile,
} from "../src/researchProfiles.ts";

describe("research profiles", () => {
    afterEach(() => {
        window.localStorage.clear();
    });

    it("keeps the profiles of each race apart", () => {
        const all = withProfile({}, Race.RACE0, "Rush", [Technology.SHIELDS])!;
        expect(profilesOf(all, Race.RACE0)).toEqual([{ name: "Rush", technologies: [Technology.SHIELDS] }]);
        expect(profilesOf(all, Race.RACE1)).toEqual([]);
    });

    it("replaces the profile of the same name, and deletes one", () => {
        let all = withProfile({}, Race.RACE0, "Rush", [Technology.SHIELDS])!;
        all = withProfile(all, Race.RACE0, " Rush ", [Technology.VRILLE])!;
        expect(profilesOf(all, Race.RACE0)).toEqual([{ name: "Rush", technologies: [Technology.VRILLE] }]);
        expect(profilesOf(withoutProfile(all, Race.RACE0, "Rush"), Race.RACE0)).toEqual([]);
    });

    it("refuses an empty or too long name, and more than 12 profiles", () => {
        expect(withProfile({}, Race.RACE0, "  ", [])).toBeNull();
        expect(withProfile({}, Race.RACE0, "x".repeat(21), [])).toBeNull();
        let all: ResearchProfiles = {};
        for (let i = 0; i < MAX_PROFILES; i++) all = withProfile(all, Race.RACE0, `P${i.toString()}`, [])!;
        expect(withProfile(all, Race.RACE0, "One more", [])).toBeNull();
        // Replacing one is still allowed
        expect(withProfile(all, Race.RACE0, "P0", [Technology.SHIELDS])).not.toBeNull();
    });

    it("keeps them in the browser", () => {
        const all = withProfile({}, Race.RACE0, "Rush", [Technology.SHIELDS])!;
        saveBrowserProfiles(all);
        expect(loadBrowserProfiles()).toEqual(all);
    });

    it("drops what is not a valid profile or technology", () => {
        window.localStorage.setItem(
            "skywar:research-profiles",
            JSON.stringify({
                race0: [
                    { name: "Ok", technologies: ["shields", "nope"] },
                    { name: "" },
                    { name: "Ok", technologies: [] },
                ],
                other: [],
            }),
        );
        expect(loadBrowserProfiles()).toEqual({ race0: [{ name: "Ok", technologies: [Technology.SHIELDS] }] });
        window.localStorage.setItem("skywar:research-profiles", "{not json");
        expect(loadBrowserProfiles()).toEqual({});
    });

    it("queues the profile's technologies first, then keeps the rest of the queue", () => {
        const profile = { name: "Rush", technologies: [Technology.PARACHUTE, Technology.VRILLE, Technology.HELICE] };
        expect(queueFromProfile(profile, [Technology.SHIELDS, Technology.HELICE, Technology.VRILLE])).toEqual([
            Technology.VRILLE,
            Technology.HELICE,
            Technology.SHIELDS,
        ]);
    });
});
