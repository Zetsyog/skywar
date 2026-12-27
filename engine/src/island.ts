import {
    buildingFootprint,
    buildingSize,
    type BuildingType,
    type IslandNews,
    type PlacedBuilding,
} from "@skywar/common";
import type { BuildingProduction, Fleet, Island, Unit } from "./state.ts";

/**
 * News kept per island: older news is dropped, so the state and the views stay the same size however long the game
 * (inferred: the original server is lost)
 */
export const MAX_ISLAND_NEWS = 50;

/** Add news to the island, dropping the oldest past MAX_ISLAND_NEWS */
export function addNews(island: Island, news: IslandNews) {
    island.news.push(news);
    if (island.news.length > MAX_ISLAND_NEWS) island.news.splice(0, island.news.length - MAX_ISLAND_NEWS);
}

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
        if (p.kind !== "building" || p.started) continue;
        if (buildingFootprint(p.x, p.y, buildingSize(p.type)).some((t) => t.x === x && t.y === y)) {
            return p;
        }
    }
    return null;
}

/**
 * @returns whether someone other than the player holds the island: an owner, or units
 */
export function isOccupied(island: Island, playerId: number): boolean {
    return (
        (island.ownerId !== null && island.ownerId !== playerId) || island.fleets.some((f) => f.ownerId !== playerId)
    );
}

/**
 * @returns the units of a player on the island, if it has any
 */
export function fleetOf(island: Island, ownerId: number): Fleet | undefined {
    return island.fleets.find((fleet) => fleet.ownerId === ownerId);
}

/**
 * Station units of a player on the island, in its fleet there
 */
export function addUnits(island: Island, ownerId: number, units: readonly Unit[]) {
    let fleet = fleetOf(island, ownerId);
    if (!fleet) {
        fleet = { ownerId, units: [] };
        island.fleets.push(fleet);
    }
    fleet.units.push(...units);
}

/**
 * Take units off the island, whoever owns them. A fleet left empty is removed.
 * @returns the units taken, in the order of `ids`
 */
export function removeUnits(island: Island, ids: readonly number[]): Unit[] {
    const removed: Unit[] = [];
    for (const id of ids) {
        for (const fleet of island.fleets) {
            const index = fleet.units.findIndex((u) => u.id === id);
            if (index < 0) continue;
            removed.push(...fleet.units.splice(index, 1));
            break;
        }
    }
    island.fleets = island.fleets.filter((fleet) => fleet.units.length > 0);
    return removed;
}
