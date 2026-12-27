import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { Race, Technology } from "@skywar/common";
import { usePreferences } from "../src/hooks/usePreferences.ts";
import { loadAccountPreferences, storePreferences } from "../src/preferences.ts";
import { loadBrowserProfiles } from "../src/researchProfiles.ts";
import { DEFAULT_SETTINGS, loadBrowserSettings } from "../src/settings.ts";

let fetchMock: Mock<typeof fetch>;

function reply(status: number, body?: unknown) {
    fetchMock.mockResolvedValueOnce(new Response(body === undefined ? null : JSON.stringify(body), { status }));
}

function stored(imported: boolean, attributes = { settings: DEFAULT_SETTINGS, researchProfiles: {} }) {
    return { data: { type: "preferences", id: "preferences", meta: { imported }, attributes } };
}

const PROFILE = { name: "Rush", technologies: [Technology.SHIELDS] };

beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
});

describe("loadAccountPreferences", () => {
    it("is null when nobody is logged in, or the account cannot be reached", async () => {
        reply(401, { errors: [] });
        expect(await loadAccountPreferences()).toBeNull();
        fetchMock.mockRejectedValueOnce(new TypeError("offline"));
        expect(await loadAccountPreferences()).toBeNull();
    });

    it("gives the account's preferences", async () => {
        const attributes = { settings: { ...DEFAULT_SETTINGS, chatTime: false }, researchProfiles: {} };
        reply(200, stored(true, attributes));
        expect(await loadAccountPreferences()).toEqual(attributes);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("imports the browser's when the account has none", async () => {
        window.localStorage.setItem("skywar:settings", JSON.stringify({ unitLifeOnMap: true }));
        window.localStorage.setItem("skywar:research-profiles", JSON.stringify({ race0: [PROFILE] }));
        const imported = {
            settings: { ...DEFAULT_SETTINGS, unitLifeOnMap: true },
            researchProfiles: { race0: [PROFILE] },
        };
        reply(200, stored(false));
        reply(200, stored(true, imported));
        expect(await loadAccountPreferences()).toEqual(imported);
        const [url, init] = fetchMock.mock.lastCall!;
        expect(url).toBe("/api/me/preferences/import");
        expect(init?.method).toBe("POST");
        expect(JSON.parse(init?.body as string)).toEqual(imported);
    });
});

describe("storePreferences", () => {
    const next = { settings: { ...DEFAULT_SETTINGS, chatName: false }, researchProfiles: { race0: [PROFILE] } };

    it("writes to the browser", async () => {
        await storePreferences("browser", { kind: "settings" }, next);
        expect(loadBrowserSettings().chatName).toBe(false);
        await storePreferences("browser", { kind: "saveProfile", race: Race.RACE0, profile: PROFILE }, next);
        expect(loadBrowserProfiles()).toEqual(next.researchProfiles);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("sends each change to the account", async () => {
        reply(200, { data: [] });
        await storePreferences("account", { kind: "settings" }, next);
        expect(fetchMock.mock.lastCall?.[0]).toBe("/api/me/preferences/settings");
        expect(JSON.parse(fetchMock.mock.lastCall?.[1]?.body as string)).toEqual(next.settings);

        reply(200, { data: [] });
        const profile = { name: "Rush hour", technologies: [Technology.VRILLE] };
        await storePreferences("account", { kind: "saveProfile", race: Race.RACE0, profile }, next);
        expect(fetchMock.mock.lastCall?.[0]).toBe("/api/me/preferences/research-profiles/race0/Rush%20hour");
        expect(fetchMock.mock.lastCall?.[1]?.method).toBe("PUT");
        expect(JSON.parse(fetchMock.mock.lastCall?.[1]?.body as string)).toEqual({
            technologies: [Technology.VRILLE],
        });

        reply(200, { data: [] });
        await storePreferences("account", { kind: "deleteProfile", race: Race.RACE0, name: "Rush" }, next);
        expect(fetchMock.mock.lastCall?.[1]?.method).toBe("DELETE");
        // The browser's are left as they were
        expect(window.localStorage.getItem("skywar:settings")).toBeNull();
    });

    it("rejects when the account refuses", async () => {
        reply(409, { errors: [] });
        await expect(
            storePreferences("account", { kind: "saveProfile", race: Race.RACE0, profile: PROFILE }, next),
        ).rejects.toThrow(/409/);
    });
});

describe("usePreferences", () => {
    it("keeps them in the browser without an account", async () => {
        reply(401);
        const { result } = renderHook(() => usePreferences(vi.fn()));
        await waitFor(() => {
            expect(fetchMock).toHaveBeenCalled();
        });
        act(() => {
            result.current.changeSetting("fastLinksOwnOnly", true);
        });
        // Tied to it, fastLinks goes on too
        expect(result.current.settings).toMatchObject({ fastLinks: true, fastLinksOwnOnly: true });
        expect(loadBrowserSettings()).toMatchObject({ fastLinks: true, fastLinksOwnOnly: true });
    });

    it("takes the account's, and tells the player when a change is not saved", async () => {
        reply(200, stored(true, { settings: DEFAULT_SETTINGS, researchProfiles: { race0: [PROFILE] } }));
        const notify = vi.fn();
        const { result } = renderHook(() => usePreferences(notify));
        await waitFor(() => {
            expect(result.current.researchProfiles).toEqual({ race0: [PROFILE] });
        });
        reply(500);
        act(() => {
            expect(result.current.saveResearchProfile(Race.RACE0, "Eco", [Technology.GEOLOGY])).toBe(true);
        });
        // Shown at once, whatever the account answers
        expect(result.current.researchProfiles.race0).toHaveLength(2);
        await waitFor(() => {
            expect(notify).toHaveBeenCalledWith("Your settings could not be saved to your account");
        });
        expect(window.localStorage.getItem("skywar:research-profiles")).toBeNull();
    });
});
