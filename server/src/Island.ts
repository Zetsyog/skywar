import {
    ISLAND_GRID_MAX,
    Lang,
    Tile,
    buildingFootprint,
    buildingSize,
    tileAt,
    type BuildingType,
    type PlacedBuilding,
} from "@skywar/common";
import seedrandom, { type PRNG } from "seedrandom";

import type { BuildingProduction, Island } from "./state.ts";
import { Utils } from "./Utils.ts";

export const DIR = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
] as const;

function emptyGrid(): Tile[][] {
    return Array.from({ length: ISLAND_GRID_MAX }, () => Array<Tile>(ISLAND_GRID_MAX).fill(Tile.EMPTY));
}

export class IslandBuilder {
    rng: PRNG;
    availableNames: string[];
    nameRefill: number = 0;
    nextId: number = 0;

    constructor(seed: string) {
        this.rng = seedrandom(seed);
        this.availableNames = [...Lang.ISLANDS];
    }

    isIn(x: number, y: number): boolean {
        let ec = 9;
        if (x + y < 20) ec -= 20 - (x + y);
        return x + y > 13 && x - y < ec && x - y > -ec && x + y < 34;
    }

    randomPos(): { x: number; y: number } {
        while (true) {
            const x = Utils.randInt(this.rng, 0, ISLAND_GRID_MAX); // isIn() rejects the upper values
            const y = Utils.randInt(this.rng, 0, ISLAND_GRID_MAX); // isIn() rejects the upper values
            if (this.isIn(x, y)) return { x: x, y: y };
        }
    }

    generateIslandGrid(centerMin: number = 11, centerMax: number = 14): Tile[][] {
        const grid = emptyGrid();

        const type = Utils.randInt(this.rng, 0, 3);

        let landSize = 47 - type * 8;
        const near: [number, number][] = [];

        const first: [number, number][] = [];
        for (let x = centerMin; x < centerMax; x++) {
            for (let y = centerMin; y < centerMax; y++) {
                first.push([x, y]);
            }
        }

        // FILL
        while (landSize > 0) {
            let p: [number, number] | undefined;
            if (first.length > 0) {
                p = first.pop();
            } else {
                if (near.length === 0) break;
                const index = Utils.randInt(this.rng, 0, near.length - 1);
                p = near.splice(index, 1)[0];
            }
            if (!p) break;
            const [px, py] = p;
            if (tileAt(grid, px, py) === Tile.EMPTY) {
                landSize--;
                grid[px]![py] = Tile.DIRT;

                for (const [dx, dy] of DIR) {
                    const nx = px + dx;
                    const ny = py + dy;
                    if (this.isIn(nx, ny) && tileAt(grid, nx, ny) === Tile.EMPTY) {
                        near.push([nx, ny]);
                    }
                }

                // NEW FOYER
                if (Utils.randInt(this.rng, 0, 2) === 0 && (landSize === 30 || landSize === 45 || landSize === 50)) {
                    const pos = this.randomPos();
                    near.push([pos.x, pos.y]);
                }
            }
        }
        // TODO ether generation
        return grid;
    }

    generateName(): string {
        if (this.availableNames.length === 0) {
            this.nameRefill++;
            this.availableNames = Lang.ISLANDS.map((name) => `${name} ${this.nameRefill}`);
        }
        const nameIdx = Utils.randInt(this.rng, 0, this.availableNames.length - 1);
        const [name] = this.availableNames.splice(nameIdx, 1);
        return name ?? "Unnamed island";
    }

    generate(x: number, y: number): Island {
        const seed = Utils.randSeed(this.rng);
        const name = this.generateName();
        return {
            id: this.nextId++,
            seed,
            name,
            x,
            y,
            ownerId: null,
            grid: this.generateIslandGrid(),
            yard: [],
            placedBuildings: [],
            fleet: null,
            population: 0,
            lastPopulationGainTick: 0,
        };
    }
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
        if (p.kind !== "building" || p.start !== -1) continue;
        if (buildingFootprint(p.x, p.y, buildingSize(p.type)).some((t) => t.x === x && t.y === y)) {
            return p;
        }
    }
    return null;
}
