import { describe, expect, it } from "vitest";
import { BuildingType, Technology, Tile } from "@skywar/common";
import { geyserLacks, lackText } from "../src/lacks.ts";

describe("lack texts", () => {
    it("says what is missing", () => {
        expect(lackText({ kind: "building", building: BuildingType.WATCH_TOWER })).toBe("Needs a Watch tower");
        expect(lackText({ kind: "technology", technology: Technology.CANON_POWDER })).toBe(
            "Needs the Gunpowder technology",
        );
        expect(lackText({ kind: "resources", missing: { material: 0, ether: 3, population: 0 } })).toBe(
            "Missing 3 ether",
        );
        expect(lackText({ kind: "unique" })).toBe("Already built");
        expect(lackText({ kind: "yardFull" })).toBe("The yard is full");
        expect(lackText({ kind: "unitLimit" })).toBe("Unit limit reached");
        expect(lackText({ kind: "population" })).toBe("Not enough population");
    });
});

describe("geyser lacks", () => {
    it("keeps ether buildings on geysers and the others off them", () => {
        expect(geyserLacks(BuildingType.PUMP, Tile.DIRT)).toEqual(["Must stand on an ether geyser"]);
        expect(geyserLacks(BuildingType.PUMP, Tile.ETHER)).toEqual([]);
        expect(geyserLacks(BuildingType.FARM, Tile.ETHER)).toEqual(["Cannot be built on an ether geyser"]);
        expect(geyserLacks(BuildingType.FARM, Tile.DIRT)).toEqual([]);
    });
});
