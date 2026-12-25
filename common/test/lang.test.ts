import { describe, expect, it } from "vitest";
import { BuildingType, ShipType } from "../src/data.ts";
import { BUILDING_TEXTS, SHIP_NAMES, constructionName } from "../src/lang.ts";
import { BUILDINGS, SHIPS } from "../src/rules/index.ts";

describe("construction texts", () => {
    it("names, describes and tells the story of every implemented building, and names every ship", () => {
        for (const def of BUILDINGS) {
            expect(BUILDING_TEXTS[def.type]?.name).toBeTruthy();
            expect(BUILDING_TEXTS[def.type]?.description).toBeTruthy();
            expect(BUILDING_TEXTS[def.type]?.flavour).toBeTruthy();
        }
        for (const def of SHIPS) expect(SHIP_NAMES[def.type]).toBeTruthy();
    });

    it("gives the display name, or the type when there is no text yet", () => {
        expect(constructionName(BuildingType.WATCH_TOWER)).toBe("Watch tower");
        expect(constructionName(ShipType.GHOST)).toBe("Ghost");
        expect(constructionName(BuildingType.TEMPLE)).toBe("temple");
        expect(constructionName(ShipType.TURTLE)).toBe("turtle");
    });
});
