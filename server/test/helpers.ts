import { type BuildingType, GameStatus, Race, Tile, buildingSize } from "@skywar/common";
import { addPlayer, attachIslandToPlayer, getIsland, setStatus } from "../src/game.ts";
import { GameManager } from "../src/gameManager.ts";
import { createConfig, type GameConfig, type Island } from "../src/state.ts";

export function createTestConfig(): GameConfig {
    return createConfig({ TIME_FACTOR: 0.01 });
}

/**
 * A game where player 0 owns island 0, whose grid is entirely land
 * (so placement tests do not depend on the generated shape).
 */
export function setupGame(material = 1000, ether = 1000) {
    const manager = new GameManager(createTestConfig(), 1);
    const game = manager.startGame("test-seed");
    const player = addPlayer(game, "Tester", Race.RACE0);
    player.material = material;
    player.ether = ether;
    attachIslandToPlayer(game, player.id, 0);
    setStatus(game, GameStatus.PLAY);
    const island = getIsland(game, 0)!;
    island.grid = island.grid.map((col) => col.map(() => Tile.DIRT));
    return { manager, game, player, island };
}

/** Place a finished building directly, bypassing the queue */
export function placeFinished(island: Island, type: BuildingType, x: number, y: number) {
    island.placedBuildings.push({
        type,
        size: buildingSize(type),
        x,
        y,
        id: 1000 + island.placedBuildings.length,
        life: 1,
        maxLife: 1,
        progress: 1,
    });
}
