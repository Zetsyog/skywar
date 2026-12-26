import { afterEach, describe, expect, it } from "vitest";
import { Race, Technology } from "@skywar/common";
import { deleteProfile, loadProfiles, MAX_PROFILES, queueFromProfile, saveProfile } from "../src/researchProfiles.ts";

describe("research profiles", () => {
    afterEach(() => {
        window.localStorage.clear();
    });

    it("keeps the profiles of each race apart", () => {
        expect(saveProfile(Race.RACE0, "Rush", [Technology.SHIELDS])).toBe(true);
        expect(loadProfiles(Race.RACE0)).toEqual([{ name: "Rush", technologies: [Technology.SHIELDS] }]);
        expect(loadProfiles(Race.RACE1)).toEqual([]);
    });

    it("replaces the profile of the same name, and deletes one", () => {
        saveProfile(Race.RACE0, "Rush", [Technology.SHIELDS]);
        saveProfile(Race.RACE0, " Rush ", [Technology.VRILLE]);
        expect(loadProfiles(Race.RACE0)).toEqual([{ name: "Rush", technologies: [Technology.VRILLE] }]);
        deleteProfile(Race.RACE0, "Rush");
        expect(loadProfiles(Race.RACE0)).toEqual([]);
    });

    it("refuses an empty or too long name, and more than 12 profiles", () => {
        expect(saveProfile(Race.RACE0, "  ", [])).toBe(false);
        expect(saveProfile(Race.RACE0, "x".repeat(21), [])).toBe(false);
        for (let i = 0; i < MAX_PROFILES; i++) expect(saveProfile(Race.RACE0, `P${i.toString()}`, [])).toBe(true);
        expect(saveProfile(Race.RACE0, "One more", [])).toBe(false);
        // Replacing one is still allowed
        expect(saveProfile(Race.RACE0, "P0", [Technology.SHIELDS])).toBe(true);
    });

    it("drops what is not a valid profile or technology", () => {
        window.localStorage.setItem(
            "skywar:research-profiles",
            JSON.stringify({ race0: [{ name: "Ok", technologies: ["shields", "nope"] }, { name: "" }], other: [] }),
        );
        expect(loadProfiles(Race.RACE0)).toEqual([{ name: "Ok", technologies: [Technology.SHIELDS] }]);
        window.localStorage.setItem("skywar:research-profiles", "{not json");
        expect(loadProfiles(Race.RACE0)).toEqual([]);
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
