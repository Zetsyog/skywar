import { buildingFootprint, buildingSize, type BuildingType, type PlacedBuilding } from "@skywar/common";
import type { BuildingProduction, Island } from "./state.ts";

/**
 * @returns whether the island has a completed building of this type
 */
export function hasBuilding(island: Island, type: BuildingType): boolean {
    return island.placedBuildings.some((b) => b.type === type && b.progress >= 1);
}

/**
 * @returns whether this type is built, being built or waiting in the yard
 */
export function hasOrPlansBuilding(island: Island, type: BuildingType): boolean {
    return (
        island.placedBuildings.some((b) => b.type === type) ||
        island.yard.some((p) => p.kind === "building" && p.type === type)
    );
}

export function getBuildingAt(island: Island, x: number, y: number): PlacedBuilding | null {
    for (const building of island.placedBuildings) {
        if (buildingFootprint(building.x, building.y, building.size).some((t) => t.x === x && t.y === y)) {
            return building;
        }
    }
    return null;
}

/**
 * @returns the queued (not yet placed) building production covering this tile, if any
 */
export function getQueuedBuildingAt(island: Island, x: number, y: number): BuildingProduction | null {
    for (const p of island.yard) {
        if (p.kind !== "building" || p.start !== -1) continue;
        if (buildingFootprint(p.x, p.y, buildingSize(p.type)).some((t) => t.x === x && t.y === y)) {
            return p;
        }
    }
    return null;
}
