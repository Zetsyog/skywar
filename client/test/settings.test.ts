import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, saveSettings, withSetting } from "../src/settings.ts";

describe("settings", () => {
    afterEach(() => {
        window.localStorage.clear();
    });

    it("starts with the original's defaults", () => {
        expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
        expect(DEFAULT_SETTINGS.inGameHelp).toBe(true);
        expect(DEFAULT_SETTINGS.fastLinks).toBe(false);
        expect(DEFAULT_SETTINGS.technologyMask).toBe(true);
        expect(DEFAULT_SETTINGS.stackShips).toBe(true);
    });

    it("keeps what was saved", () => {
        saveSettings({ ...DEFAULT_SETTINGS, unitLifeOnMap: true });
        expect(loadSettings().unitLifeOnMap).toBe(true);
    });

    it("ignores unknown keys, wrong types and unreadable data", () => {
        window.localStorage.setItem("skywar:settings", JSON.stringify({ inGameHelp: "no", other: true }));
        expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
        window.localStorage.setItem("skywar:settings", "{not json");
        expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    });

    it("ties the quick link flags together, as Param.toggleFlag does", () => {
        const ownOnly = withSetting(DEFAULT_SETTINGS, "fastLinksOwnOnly", true);
        expect(ownOnly).toMatchObject({ fastLinks: true, fastLinksOwnOnly: true });
        expect(withSetting(ownOnly, "fastLinks", false)).toMatchObject({ fastLinks: false, fastLinksOwnOnly: false });
    });
});
