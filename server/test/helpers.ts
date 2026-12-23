import { BuildingType, GameStatus, Race, Tile } from "@skywar/common";
import { registerOriginalBuildings } from "../src/BuildingLogic.ts";
import { GameLogic } from "../src/GameLogic.ts";
import GameManager from "../src/GameManager.ts";
import type Island from "../src/Island.ts";
import Player, { PlayerProfile } from "../src/Player.ts";
import { registerOriginalShips } from "../src/ShipLogic.ts";

export function createLogic(): GameLogic {
    const logic = new GameLogic();
    logic.config.TIME_FACTOR = 0.01;
    registerOriginalBuildings(logic);
    registerOriginalShips(logic);
    return logic;
}

/**
 * A game where player 0 owns island 0, whose grid is entirely land
 * (so placement tests do not depend on the generated shape).
 */
export function createGame(material = 1000, ether = 1000) {
    const logic = createLogic();
    const manager = new GameManager(logic, 1);
    const game = manager.startGame("test-seed");
    const player = new Player(0, Race.RACE0, new PlayerProfile("Tester"));
    player.material = material;
    player.ether = ether;
    game.players.push(player);
    game.attachIslandToPlayer(0, 0);
    game.setStatus(GameStatus.PLAY);
    const island = game.getIsland(0)!;
    island.grid = island.grid.map((col) => col.map(() => Tile.DIRT));
    return { logic, manager, game, player, island };
}

/** Place a finished building directly, bypassing the queue */
export function placeFinished(island: Island, type: BuildingType, x: number, y: number, size = 1) {
    island.placedBuildings.push({
        type,
        size,
        x,
        y,
        id: 1000 + island.placedBuildings.length,
        life: 1,
        maxLife: 1,
        progress: 1,
    });
    island.dirty = true;
}
