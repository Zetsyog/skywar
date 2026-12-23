import {
    BuildingType,
    ISLAND_GRID_MAX,
    Tile,
    buildingFootprint,
    tileAt,
    type ConstructionOrder,
    type DataConstruct,
    type Fleet,
    type IslandInfo,
    type PlacedBuilding,
    type PlayerInfo,
} from "@skywar/common";
import { Lang } from "@skywar/common";
import seedrandom, { type PRNG } from "seedrandom";

import type Player from "./Player.ts";
import { BuildingProduction, type Production } from "./Production.ts";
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

class IslandBuilder {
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
        const island = new Island(this.nextId++, seed, x, y);
        island.name = this.generateName();
        island.grid = this.generateIslandGrid();
        return island;
    }
}

class Island {
    seed: string;
    rng: PRNG;
    id: number;
    name: string = "Unnamed island";
    x: number;
    y: number;
    owner: Player | null = null;

    // constructions
    fleet: Fleet | null = null;
    grid: Tile[][] = emptyGrid();

    yard: Production[] = [];
    isProducing: boolean = false;
    dirty: boolean = false;

    availableConstructions: ConstructionOrder[] = [];

    placedBuildings: PlacedBuilding[] = [];

    // resources
    population: number = 0;
    food: number = 0;
    attack: number = 0;
    defense: number = 0;
    view: number = 0;

    /** Game tick of the last population change (growth or colonisation) */
    lastPopulationGainTick: number = 0;

    constructor(id: number, seed: string, x: number, y: number) {
        this.seed = seed;
        this.rng = seedrandom(seed);
        this.id = id;
        this.x = x;
        this.y = y;
    }

    /**
     * Full island state. Only meant for the island owner.
     */
    getIslandInfo(): IslandInfo {
        let owner: PlayerInfo | null = null;
        if (this.owner) {
            owner = {
                id: this.owner.id,
                name: this.owner.profile.name,
                status: this.owner.status,
            };
        }

        const yard = this.yard.map((p): DataConstruct => {
            const construct: DataConstruct = {
                type: p.type,
                counter: {
                    start: p.start,
                    end: p.start + p.duration,
                },
            };
            if (p instanceof BuildingProduction) {
                construct.x = p.x;
                construct.y = p.y;
            }
            return construct;
        });

        return {
            type: "islands",
            id: this.id.toString(),
            attributes: {
                name: this.name,
                x: this.x,
                y: this.y,
                population: this.population,
                food: this.food,
                attack: this.attack,
                defense: this.defense,
                grid: this.grid,
                availableConstructions: this.availableConstructions,
                placedBuildings: this.placedBuildings,
                fleet: this.fleet,
                owner: owner,
                events: [],
                yard: yard,
            },
        };
    }

    /**
     * Island state visible to anyone: position, shape and owner.
     * TODO: reveal buildings and fleets according to fog of war
     */
    getPublicIslandInfo(): IslandInfo {
        return {
            type: "islands",
            id: this.id.toString(),
            attributes: {
                name: this.name,
                x: this.x,
                y: this.y,
                population: 0,
                food: 0,
                attack: 0,
                defense: 0,
                grid: this.grid,
                availableConstructions: [],
                placedBuildings: [],
                fleet: null,
                owner: this.owner
                    ? { id: this.owner.id, name: this.owner.profile.name, status: this.owner.status }
                    : null,
                events: [],
                yard: [],
            },
        };
    }

    /**
     * @returns whether the island has a completed building of this type
     */
    hasBuilding(building: BuildingType): boolean {
        return this.placedBuildings.some((b) => b.type === building && b.progress >= 1);
    }

    /**
     * @returns whether this type is built, being built or waiting in the yard
     */
    hasOrPlansBuilding(building: BuildingType): boolean {
        return (
            this.placedBuildings.some((b) => b.type === building) ||
            this.yard.some((p) => p instanceof BuildingProduction && p.type === building)
        );
    }

    getBuildingAt(x: number, y: number): PlacedBuilding | null {
        for (const building of this.placedBuildings) {
            if (buildingFootprint(building.x, building.y, building.size).some((t) => t.x === x && t.y === y)) {
                return building;
            }
        }
        return null;
    }

    /**
     * @returns the queued (not yet placed) building production covering this tile, if any
     */
    getQueuedBuildingAt(x: number, y: number, sizeOf: (type: BuildingType) => number): BuildingProduction | null {
        for (const p of this.yard) {
            if (!(p instanceof BuildingProduction) || p.start !== -1) continue;
            if (buildingFootprint(p.x, p.y, sizeOf(p.type)).some((t) => t.x === x && t.y === y)) {
                return p;
            }
        }
        return null;
    }
}
export { IslandBuilder };
export default Island;
