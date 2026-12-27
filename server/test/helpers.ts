import { type BuildingType, buildingSize } from "@skywar/common";
import { createConfig, type Game, type GameConfig, type Island } from "@skywar/engine";
import type { CreateGameOptions, InProcessGameHost } from "../src/game/gameHost.ts";

export function createTestConfig(): GameConfig {
    return createConfig({ TIME_FACTOR: 0.01 });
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

/** Create a game on the host, and give it back to look into and change */
export function startGame(host: InProcessGameHost, seed: string, options?: CreateGameOptions): Game {
    return host.getGame(host.create(seed, options))!;
}
