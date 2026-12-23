import { BuildingType, ISLAND_GRID_MAX, Tile } from "@skywar/common";
import { describe, expect, it } from "vitest";
import { createGame } from "./helpers.ts";

describe("building placement", () => {
    it("accepts coordinate 0", () => {
        const { logic, player, island } = createGame();
        expect(logic.checkBuilding(player, island, BuildingType.FARM, 0, 0)).toBe("Missing required buildings");
        expect(logic.checkBuildingPlacement(player, island, BuildingType.FARM, 0, 0)).toBeNull();
    });

    it("refuses a big building whose footprint leaves the grid, without throwing", () => {
        const { logic, player, island } = createGame();
        const max = ISLAND_GRID_MAX - 1;
        // size 2 extends to x+1 and y-1
        expect(logic.checkBuildingPlacement(player, island, BuildingType.TOWNHALL, max, 5)).toBe(
            "Cannot build on void",
        );
        expect(logic.checkBuildingPlacement(player, island, BuildingType.TOWNHALL, 5, 0)).toBe("Cannot build on void");
        expect(logic.checkBuildingPlacement(player, island, BuildingType.TOWNHALL, 5, 5)).toBeNull();
    });

    it("refuses void tiles", () => {
        const { logic, player, island } = createGame();
        island.grid[7]![7] = Tile.EMPTY;
        expect(logic.checkBuildingPlacement(player, island, BuildingType.FARM, 7, 7)).toBe("Cannot build on void");
    });
});
