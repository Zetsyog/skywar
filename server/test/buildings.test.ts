import { describe, expect, it } from "vitest";
import { BuildingType, ShipType, Technology, getBuildingDef } from "@skywar/common";
import { hasBuilding } from "../src/island.ts";
import { addRuin, demolishBuilding, enqueueBuildingOrder, enqueueShipOrder, isPaused } from "../src/rules/index.ts";
import { placeFinished, setupGame } from "./helpers.ts";

describe("demolishing a building", () => {
    it("removes a finished building, from any of its tiles, and leaves no ruin", () => {
        const { game, player, island } = setupGame();
        placeFinished(island, BuildingType.FIELD, 12, 12); // 2×2: also covers (13, 11)
        const material = player.material;
        demolishBuilding(game, 0, 0, 13, 11);
        expect(island.placedBuildings).toEqual([]);
        expect(island.ruins).toEqual([]);
        expect(player.material).toBe(material);
    });

    it("refunds the full cost with RECYCLE", () => {
        const { game, player, island } = setupGame(0, 0);
        player.technologies.push(Technology.RECYCLE);
        placeFinished(island, BuildingType.WORKSHOP, 12, 12);
        demolishBuilding(game, 0, 0, 12, 12);
        expect(player.material).toBe(getBuildingDef(BuildingType.WORKSHOP)!.cost.material);
    });

    it("never demolishes the townhall", () => {
        const { game, island } = setupGame();
        placeFinished(island, BuildingType.TOWNHALL, 12, 12);
        expect(() => {
            demolishBuilding(game, 0, 0, 12, 12);
        }).toThrow("You cannot demolish your townhall: you would lose the game");
        expect(hasBuilding(island, BuildingType.TOWNHALL)).toBe(true);
    });

    it("refuses a building under construction, an empty tile and another player's island", () => {
        const { game } = setupGame();
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 12, 12);
        expect(() => {
            demolishBuilding(game, 0, 0, 12, 12);
        }).toThrow(/cancel it in the yard/);
        expect(() => {
            demolishBuilding(game, 0, 0, 5, 5);
        }).toThrow("There is no building here");
        expect(() => {
            demolishBuilding(game, 0, 1, 12, 12);
        }).toThrow(/own the island/);
    });

    it("pauses the production that needed it", () => {
        const { game, player, island } = setupGame();
        player.technologies.push(Technology.COMMUNICATION);
        placeFinished(island, BuildingType.WORKSHOP, 12, 12);
        island.population = 5;
        enqueueShipOrder(game, 0, 0, ShipType.APICOPTER);
        demolishBuilding(game, 0, 0, 12, 12);
        expect(isPaused(game, island, island.yard[0]!)).toBe(true);
    });
});

describe("ruins", () => {
    it("are left by addRuin and cleared by a new building on any of their tiles", () => {
        const { game, island } = setupGame();
        placeFinished(island, BuildingType.FIELD, 12, 12);
        addRuin(island, island.placedBuildings[0]!);
        addRuin(island, { ...island.placedBuildings[0]!, type: BuildingType.FARM, x: 20, y: 20 });
        island.placedBuildings = [];
        expect(island.ruins).toEqual([
            { type: BuildingType.FIELD, x: 12, y: 12 },
            { type: BuildingType.FARM, x: 20, y: 20 },
        ]);

        // a ruin does not block building; the Weaver covers (13, 11), one tile of the Field's ruin
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 13, 11);
        expect(island.ruins).toEqual([{ type: BuildingType.FARM, x: 20, y: 20 }]);
    });
});
