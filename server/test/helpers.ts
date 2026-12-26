import { type BuildingType, buildingSize } from "@skywar/common";
import { createConfig, type GameConfig, type Island } from "@skywar/engine";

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
