import { BuildingType, ISLAND_GRID_MAX, Tile } from "@skywar/common";
import { describe, expect, it } from "vitest";
import { checkBuilding, checkBuildingPlacement } from "../src/rules/index.ts";
import { setupGame } from "./helpers.ts";

describe("building placement", () => {
    it("accepts coordinate 0", () => {
        const { game, player, island } = setupGame();
        expect(checkBuilding(game, player, island, BuildingType.FARM, 0, 0)).toBe("Missing required buildings");
        expect(checkBuildingPlacement(game, player, island, BuildingType.FARM, 0, 0)).toBeNull();
    });

    it("refuses a big building whose footprint leaves the grid, without throwing", () => {
        const { game, player, island } = setupGame();
        const max = ISLAND_GRID_MAX - 1;
        // size 2 extends to x+1 and y-1
        expect(checkBuildingPlacement(game, player, island, BuildingType.TOWNHALL, max, 5)).toBe(
            "Cannot build on void",
        );
        expect(checkBuildingPlacement(game, player, island, BuildingType.TOWNHALL, 5, 0)).toBe("Cannot build on void");
        expect(checkBuildingPlacement(game, player, island, BuildingType.TOWNHALL, 5, 5)).toBeNull();
    });

    it("refuses void tiles", () => {
        const { game, player, island } = setupGame();
        island.grid[7]![7] = Tile.EMPTY;
        expect(checkBuildingPlacement(game, player, island, BuildingType.FARM, 7, 7)).toBe("Cannot build on void");
    });
});
