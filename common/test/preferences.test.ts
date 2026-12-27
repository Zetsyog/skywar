import { describe, expect, it } from "vitest";
import { Race, Technology } from "../src/data.ts";
import {
    ClientSettingsSchema,
    DEFAULT_CLIENT_SETTINGS,
    ResearchProfilesSchema,
    withDefaultSettings,
} from "../src/preferences.ts";

describe("client settings", () => {
    it("keep the known flags only, each missing one at its default", () => {
        const parsed = ClientSettingsSchema.parse({ chatTime: false, unknown: true });
        expect(parsed).toEqual({ chatTime: false });
        expect(withDefaultSettings(parsed)).toEqual({ ...DEFAULT_CLIENT_SETTINGS, chatTime: false });
        expect(ClientSettingsSchema.safeParse({ chatTime: "no" }).success).toBe(false);
    });
});

describe("research profiles", () => {
    const profile = { name: " Rush ", technologies: [Technology.SHIELDS] };

    it("trim the names, and refuse two of a name in a race", () => {
        expect(ResearchProfilesSchema.parse({ [Race.RACE0]: [profile] })).toEqual({
            [Race.RACE0]: [{ name: "Rush", technologies: [Technology.SHIELDS] }],
        });
        expect(ResearchProfilesSchema.safeParse({ [Race.RACE0]: [profile, profile] }).success).toBe(false);
        expect(ResearchProfilesSchema.safeParse({ [Race.RACE1]: [profile], [Race.RACE0]: [profile] }).success).toBe(
            true,
        );
    });

    it("refuse another race, more than 12, and a technology that is not one", () => {
        expect(ResearchProfilesSchema.safeParse({ race9: [] }).success).toBe(false);
        const many = Array.from({ length: 13 }, (_, i) => ({ name: `P${i.toString()}`, technologies: [] }));
        expect(ResearchProfilesSchema.safeParse({ [Race.RACE0]: many }).success).toBe(false);
        expect(
            ResearchProfilesSchema.safeParse({ [Race.RACE0]: [{ name: "A", technologies: ["nope"] }] }).success,
        ).toBe(false);
    });
});
