import { describe, expect, it } from "vitest";
import { BuildingType, ISLAND_GRID_MAX, Tile } from "@skywar/common";
import { attachIslandToPlayer, getIsland } from "../src/game.ts";
import { checkBuilding, checkBuildingPlacement, enqueueBuildingOrder } from "../src/rules/index.ts";
import { placeFinished, setupGame } from "./helpers.ts";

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

    it("accepts the far corner of the grid", () => {
        const { game, player, island } = setupGame();
        const max = ISLAND_GRID_MAX - 1;
        expect(checkBuildingPlacement(game, player, island, BuildingType.FARM, max, max)).toBeNull();
    });

    it("refuses a big building when one tile of its footprint is void", () => {
        const { game, player, island } = setupGame();
        island.grid[13]![11] = Tile.EMPTY; // (x+1, y-1) of an anchor at (12, 12)
        expect(checkBuildingPlacement(game, player, island, BuildingType.TOWNHALL, 12, 12)).toBe(
            "Cannot build on void",
        );
    });

    it.each([
        [12, 12],
        [13, 11],
        [12, 11],
        [13, 12],
    ])("refuses a building on tile (%i, %i) of a built 2×2", (x, y) => {
        const { game, player, island } = setupGame();
        placeFinished(island, BuildingType.TOWNHALL, 12, 12);
        expect(checkBuildingPlacement(game, player, island, BuildingType.FARM, x, y)).toBe(
            "There is already a building here",
        );
    });

    it("accepts a building next to a 2×2", () => {
        const { game, player, island } = setupGame();
        placeFinished(island, BuildingType.TOWNHALL, 12, 12);
        expect(checkBuildingPlacement(game, player, island, BuildingType.FARM, 14, 12)).toBeNull();
        expect(checkBuildingPlacement(game, player, island, BuildingType.FARM, 12, 10)).toBeNull();
    });

    it("refuses a big building that would overlap a queued one", () => {
        const { game, player, island } = setupGame(10_000, 10_000);
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 10, 10);
        enqueueBuildingOrder(game, 0, 0, BuildingType.WEAVER, 14, 14); // waits behind the first one
        expect(checkBuildingPlacement(game, player, island, BuildingType.FIELD, 13, 15)).toBe(
            "A building is already planned here",
        );
    });

    it("refuses a second unique building on another island of the same player", () => {
        const { game, player, island } = setupGame();
        placeFinished(island, BuildingType.TOWNHALL, 12, 12);
        attachIslandToPlayer(game, player.id, 1);
        const other = getIsland(game, 1)!;
        other.grid = other.grid.map((col) => col.map(() => Tile.DIRT));
        expect(checkBuildingPlacement(game, player, other, BuildingType.TOWNHALL, 12, 12)).toBe(
            "This building is unique and you already have one",
        );
    });

    it("allows one building unique per island on each island", () => {
        const { game, player, island } = setupGame();
        placeFinished(island, BuildingType.QUARRY, 12, 12);
        expect(checkBuildingPlacement(game, player, island, BuildingType.QUARRY, 20, 20)).toBe(
            "This building is unique per island and this island already has one",
        );
        attachIslandToPlayer(game, player.id, 1);
        const other = getIsland(game, 1)!;
        other.grid = other.grid.map((col) => col.map(() => Tile.DIRT));
        expect(checkBuildingPlacement(game, player, other, BuildingType.QUARRY, 12, 12)).toBeNull();
    });
});

describe("ether geysers", () => {
    it("puts buildings that need an ether source on a geyser, and only there", () => {
        const { game, player, island } = setupGame();
        island.grid[7]![7] = Tile.ETHER;
        expect(checkBuildingPlacement(game, player, island, BuildingType.PUMP, 8, 8)).toBe(
            "This building must stand on an ether geyser",
        );
        expect(checkBuildingPlacement(game, player, island, BuildingType.PUMP, 7, 7)).toBeNull();
        expect(checkBuildingPlacement(game, player, island, BuildingType.FOUNDRY, 7, 7)).toBeNull();
    });

    it("keeps other buildings off geysers, even with one tile of their footprint", () => {
        const { game, player, island } = setupGame();
        island.grid[13]![11] = Tile.ETHER; // (x+1, y-1) of an anchor at (12, 12)
        expect(checkBuildingPlacement(game, player, island, BuildingType.FARM, 13, 11)).toBe(
            "Cannot build on an ether geyser",
        );
        expect(checkBuildingPlacement(game, player, island, BuildingType.TOWNHALL, 12, 12)).toBe(
            "Cannot build on an ether geyser",
        );
    });
});
