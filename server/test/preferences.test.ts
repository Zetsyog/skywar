import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_CLIENT_SETTINGS, Race, Technology } from "@skywar/common";
import { type AccountsServer, Browser, startAccountsServer } from "./accounts.ts";

let server: AccountsServer;
let browser: Browser;

beforeEach(async () => {
    server = await startAccountsServer();
    browser = new Browser(server.base);
    await browser.post("/auth/dev", { name: "Carol" });
});

afterEach(async () => {
    await server.close();
});

async function preferences(b = browser) {
    const answer = await b.get("/me/preferences");
    expect(answer.status).toBe(200);
    return answer.body?.data as {
        meta: { imported: boolean };
        attributes: { settings: Record<string, boolean>; researchProfiles: Record<string, unknown[]> };
    };
}

const PROFILE = "/me/preferences/research-profiles/race0";

describe("preferences", () => {
    it("need a session", async () => {
        const anonymous = new Browser(server.base);
        expect((await anonymous.get("/me/preferences")).status).toBe(401);
        expect((await anonymous.post("/me/preferences/import", { settings: {}, researchProfiles: {} })).status).toBe(
            401,
        );
        expect((await anonymous.request("PUT", "/me/preferences/settings", {})).status).toBe(401);
        expect((await anonymous.request("PUT", `${PROFILE}/A`, { technologies: [] })).status).toBe(401);
        expect((await anonymous.request("DELETE", `${PROFILE}/A`)).status).toBe(401);
    });

    it("are the defaults, not imported, until the account stores some", async () => {
        expect(await preferences()).toEqual({
            type: "preferences",
            id: "preferences",
            meta: { imported: false },
            attributes: { settings: DEFAULT_CLIENT_SETTINGS, researchProfiles: {} },
        });
    });

    it("import what the browser kept, once", async () => {
        const profile = { name: "Eco", technologies: [Technology.GEOLOGY] };
        const imported = await browser.post("/me/preferences/import", {
            settings: { yardTotalTime: true, unknown: true },
            researchProfiles: { [Race.RACE0]: [profile] },
        });
        expect(imported.status).toBe(200);
        const expected = {
            meta: { imported: true },
            attributes: {
                settings: { ...DEFAULT_CLIENT_SETTINGS, yardTotalTime: true },
                researchProfiles: { [Race.RACE0]: [profile] },
            },
        };
        expect(imported.body?.data).toMatchObject(expected);
        // Another browser's import changes nothing
        const again = await browser.post("/me/preferences/import", {
            settings: { chatTime: false },
            researchProfiles: {},
        });
        expect(again.body?.data).toMatchObject(expected);
        expect(await preferences()).toMatchObject(expected);
    });

    it("refuse an import with bad profiles", async () => {
        const many = Array.from({ length: 13 }, (_, i) => ({ name: `P${i.toString()}`, technologies: [] }));
        const twice = [
            { name: "A", technologies: [] },
            { name: "A", technologies: [] },
        ];
        for (const profiles of [
            many,
            twice,
            [{ name: "", technologies: [] }],
            [{ name: "A", technologies: ["NOPE"] }],
        ]) {
            const answer = await browser.post("/me/preferences/import", {
                settings: {},
                researchProfiles: { [Race.RACE0]: profiles },
            });
            expect(answer.status).toBe(400);
        }
        expect((await preferences()).meta.imported).toBe(false);
    });

    it("store the settings", async () => {
        const settings = { ...DEFAULT_CLIENT_SETTINGS, inGameHelp: false, selectionOnTop: true };
        expect((await browser.request("PUT", "/me/preferences/settings", settings)).status).toBe(200);
        expect(await preferences()).toMatchObject({ meta: { imported: true }, attributes: { settings } });
        expect((await browser.request("PUT", "/me/preferences/settings", { inGameHelp: "no" })).status).toBe(400);
        expect((await preferences()).attributes.settings).toEqual(settings);
    });

    it("save, replace and delete research profiles", async () => {
        const save = (name: string, technologies: string[]) =>
            browser.request("PUT", `${PROFILE}/${encodeURIComponent(name)}`, { technologies });
        expect((await save("Eco", [Technology.GEOLOGY])).status).toBe(200);
        expect((await save("Long name", [Technology.VRILLE])).status).toBe(200);
        expect((await save("Eco", [Technology.ETHERODUC])).status).toBe(200);
        expect((await preferences()).attributes.researchProfiles).toEqual({
            [Race.RACE0]: [
                { name: "Eco", technologies: [Technology.ETHERODUC] },
                { name: "Long name", technologies: [Technology.VRILLE] },
            ],
        });
        expect((await browser.request("DELETE", `${PROFILE}/Eco`)).status).toBe(200);
        expect((await browser.request("DELETE", `${PROFILE}/Eco`)).status).toBe(404);
        expect((await preferences()).attributes.researchProfiles[Race.RACE0]).toHaveLength(1);
    });

    it("refuse a 13th profile, a bad race, name or technology", async () => {
        for (let i = 1; i < 12; i++) {
            expect((await browser.request("PUT", `${PROFILE}/P${i.toString()}`, { technologies: [] })).status).toBe(
                200,
            );
        }
        expect((await browser.request("PUT", `${PROFILE}/Long name`, { technologies: [] })).status).toBe(200);
        expect((await browser.request("PUT", `${PROFILE}/P13`, { technologies: [] })).status).toBe(409);
        // Replacing one at the limit is fine
        expect((await browser.request("PUT", `${PROFILE}/P1`, { technologies: [] })).status).toBe(200);
        const other = "/me/preferences/research-profiles/race9/A";
        expect((await browser.request("PUT", other, { technologies: [] })).status).toBe(404);
        expect((await browser.request("PUT", `${PROFILE}/${"x".repeat(21)}`, { technologies: [] })).status).toBe(400);
        expect((await browser.request("PUT", `${PROFILE}/A`, { technologies: ["NOPE"] })).status).toBe(400);
    });

    it("are each account's own", async () => {
        await browser.request("PUT", `${PROFILE}/Eco`, { technologies: [] });
        const dave = new Browser(server.base);
        await dave.post("/auth/dev", { name: "Dave" });
        expect(await preferences(dave)).toMatchObject({
            meta: { imported: false },
            attributes: { researchProfiles: {} },
        });
        // The same account in another browser has them
        const phone = new Browser(server.base);
        await phone.post("/auth/dev", { name: "Carol" });
        expect((await preferences(phone)).attributes.researchProfiles[Race.RACE0]).toHaveLength(1);
    });
});
