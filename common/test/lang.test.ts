import { describe, expect, it } from "vitest";
import {
    BuildingCategory,
    BuildingType,
    ShipCapacityType,
    ShipStatus,
    ShipType,
    type Technology,
} from "../src/data.ts";
import {
    buildingCategoryText,
    buildingText,
    constructionName,
    shipCapacityText,
    shipName,
    shipStatusText,
    technologyText,
} from "../src/lang.ts";
import { BUILDINGS, SHIPS } from "../src/rules/index.ts";

describe("construction texts", () => {
    it("names, describes and tells the story of every implemented building, and names every ship", () => {
        for (const def of BUILDINGS) {
            expect(buildingText(def.type)?.name).toBeTruthy();
            expect(buildingText(def.type)?.description).toBeTruthy();
            expect(buildingText(def.type)?.flavour).toBeTruthy();
        }
        for (const def of SHIPS) expect(shipName(def.type)).toBeTruthy();
    });

    it("gives the display name, or the type when there is no text yet", () => {
        expect(constructionName(BuildingType.WATCH_TOWER)).toBe("Watch tower");
        expect(constructionName(ShipType.GHOST)).toBe("Ghost");
        expect(constructionName(BuildingType.TEMPLE)).toBe("temple");
        expect(constructionName(ShipType.TURTLE)).toBe("turtle");
    });
});

describe("capacity, status and category texts", () => {
    it("numbers the capacities that have a number", () => {
        expect(shipCapacityText({ kind: ShipCapacityType.BOMB, n: 20 })).toBe("Bomber(20)");
        expect(shipCapacityText({ kind: ShipCapacityType.STEALTH, n: 0 })).toBe("Stealth");
    });

    it("gives the key of a text that is missing, as i18next does", () => {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- a technology with no text, which the types rule out
        expect(technologyText("nope" as Technology).name).toBe("technology.nope.name");
    });

    it("names the statuses and the categories", () => {
        expect(shipStatusText(ShipStatus.POISON).name).toBe("Acid");
        expect(buildingCategoryText(BuildingCategory.FOOD)).toEqual({
            name: "Food",
            description: "the buildings that produce food",
        });
    });
});
