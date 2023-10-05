import { ShipType, BuildingType, ISLAND_GRID_MAX, Tile, IslandInfo, ConstructionOrder, Construction, PlacedBuilding, Cost, DataConstruct, Fleet, PlayerInfo } from "Common/Data";
import seedrandom, { PRNG } from "seedrandom"

import Player from "./Player";
import { BuildingLogic } from "./BuildingLogic";
import { ShipLogic } from "./ShipLogic";
import { Game } from "./Game";
import { BuildingProduction, Production, ShipProduction } from "./Production";
import { stat } from "fs";
import { Utils } from "./Utils";
import Lang from "Common/Lang";

export const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];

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
        var ec = 9;
        if (x + y < 20) ec -= 20 - (x + y);
        return x + y > 13 && x - y < ec && x - y > -ec && x + y < 34;

    }

    randomPos(): { x: number, y: number } {
        while (true) {
            var x = Utils.randInt(this.rng, 0, ISLAND_GRID_MAX);
            var y = Utils.randInt(this.rng, 0, ISLAND_GRID_MAX);
            if (this.isIn(x, y)) return { x: x, y: y };
        }
    }

    generateIslandGrid(centerMin: number = 11, centerMax: number = 14): Tile[][] {
        let grid: Tile[][] = [];
        for (let i = 0; i < ISLAND_GRID_MAX; i++) {
            grid[i] = [];
            for (let j = 0; j < ISLAND_GRID_MAX; j++) {
                grid[i][j] = Tile.EMPTY;
            }
        }

        let type = Utils.randInt(this.rng, 0, 3);

        let landSize = 47 - type * 8;
        let near: [number, number][] = [];
        let list = [];

        let first: [number, number][] = [];
        for (let x = centerMin; x < centerMax; x++) {
            for (let y = centerMin; y < centerMax; y++) {
                first.push([x, y]);
            }
        }

        let side = 4.0;

        // FILL
        while (landSize > 0) {
            let p: [number, number] = [0, 0];
            if (first.length > 0) {
                p = first.pop() as [number, number];
            } else {
                let index = Utils.randInt(this.rng, 0, near.length - 1);
                p = near[index];
                near.splice(index, 1);
            }
            if (grid[p[0]][p[1]] == Tile.EMPTY) {
                landSize--;
                grid[p[0]][p[1]] = Tile.DIRT;
                list.push(p);

                DIR.forEach((d) => {
                    let nx = p[0] + d[0];
                    let ny = p[1] + d[1];
                    if (grid[nx][ny] == 0 && this.isIn(nx, ny)) {
                        near.push([nx, ny]);
                    }
                });

                // NEW FOYER
                if (Utils.randInt(this.rng, 0, 2) == 0 && (landSize == 30 || landSize == 45 || landSize == 50)) {
                    let p = this.randomPos();
                    near.push([p.x, p.y]);
                }

            }
        }
        // TODO ether generation
        return grid;
    }

    generateName(): string {
        if (this.availableNames.length == 0) {
            this.nameRefill++;
            this.availableNames = [...Lang.ISLANDS];
            for (let name of this.availableNames) {
                name += " " + this.nameRefill;
            }
        }
        let nameIdx = Utils.randInt(this.rng, 0, this.availableNames.length - 1);
        let name = this.availableNames[nameIdx];
        this.availableNames.splice(nameIdx, 1);
        return name;
    }

    generate(game: Game, x: number, y: number): Island {
        let seed = Utils.randSeed(this.rng);
        let island = new Island(this.nextId++, seed, x, y, game);
        island.name = this.generateName();
        island.grid = this.generateIslandGrid();

        return island;


    }
}

class Island {
    seed: string;
    rng: PRNG;
    // TODO remove
    game: Game;
    id: number;
    name: string = "Unamed island";
    x: number;
    y: number;
    owner: Player | null = null;

    // constructions
    fleet: Fleet | null;
    grid: number[][];

    yard: Production[] = [];
    isProducing: boolean = false;
    isDirty: boolean = false;

    availableShips: ShipType[] = [];
    availableBuildings: BuildingType[] = [];

    placedBuildings: PlacedBuilding[] = [];

    // resources
    population: number;
    food: number;
    attack: number;
    defense: number;
    view: number;

    lastPopulationGain: number = Date.now();

    constructor(
        id: number,
        seed: string,
        x: number,
        y: number,
        game: Game
    ) {
        this.seed = seed;
        this.rng = seedrandom(seed);
        this.game = game;
        this.id = id;

        this.x = x;
        this.y = y;
        this.population = 0;
        this.food = 0;
        this.attack = 0;
        this.defense = 0;
        this.view = 0;

        this.fleet = null;

        // init grid
        this.grid = [];
        for (let i = 0; i < ISLAND_GRID_MAX; i++) {
            this.grid[i] = [];
            for (let j = 0; j < ISLAND_GRID_MAX; j++) {
                this.grid[i][j] = 0;
            }
        }

        // init available ships
        this.availableShips.push(ShipType.APICOPTER);
        this.availableShips.push(ShipType.DRAKKAR);
    }

    // TODO move to game logic
    getAvailableConstructionOrder(): ConstructionOrder[] {
        let constructions: ConstructionOrder[] = [];

        this.availableBuildings.forEach((building) => {
            let logic = this.game.logic.getBuilding(building);
            constructions.push({
                type: building,
                cost: logic.cost,
                // TODO: real time cost computation
                timeCost: logic.baseBuildTime,
                inQueue: 0
            })
        });

        this.availableShips.forEach((ship) => {
            let logic = this.game.logic.getShip(ship);
            constructions.push({
                type: ship,
                cost: logic.cost,
                timeCost: logic.baseBuildTime,
                inQueue: 0
            })
        });

        return constructions;
    }

    getIslandInfo(): IslandInfo {
        let owner: PlayerInfo | null = null;
        if (this.owner) {
            owner = {
                id: this.owner.id,
                name: this.owner.profile.name,
                status: this.owner.status
            };
        }

        let yard = this.yard.map((p, idx) => {
            let construct: DataConstruct = {
                type: BuildingType.ARCHIMORTAR,
                counter: {
                    start: p.start,
                    end: p.start + p.duration
                }
            }
            if (p instanceof BuildingProduction) {
                construct = {
                    type: p.type,
                    counter: {
                        start: p.start,
                        end: p.start + p.duration
                    },
                    x: p.x,
                    y: p.y
                }
            }
            if (p instanceof ShipProduction) {
                construct = {
                    type: p.type,
                    counter: {
                        start: p.start,
                        end: p.start + p.duration
                    }
                };
            }
            return construct;
        });

        let islandInfo: IslandInfo = {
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
                availableConstructions: this.getAvailableConstructionOrder(),
                placedBuildings: this.placedBuildings,
                fleet: this.fleet,
                owner: owner,
                events: [],
                yard: yard
            }
        }


        // TODO: copy other fields

        return islandInfo;
    }

    getPublicIslandInfo(): IslandInfo {

        let islandInfo: IslandInfo = {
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
                placedBuildings: this.placedBuildings,
                fleet: this.fleet,
                owner: null,
                events: [],
                yard: []
            }
        }

        return islandInfo;
    }

    hasBuilding(building: BuildingType): boolean {
        for (let b of this.placedBuildings) {
            if (b.type == building && b.progress == 1) {
                return true;
            }
        }
        return false;
    }

    getBuildingAt(x: number, y: number): PlacedBuilding | null {
        for (let building of this.placedBuildings) {
            if (building.x == x && building.y == y) {
                return building;
            }
            let logic = this.game.logic.getBuilding(building.type);
            if (logic.size == 2) {
                if (building.x + 1 == x && building.y - 1 == y) {
                    return building;
                }
                if (building.x == x && building.y - 1 == y) {
                    return building;
                }
                if (building.x + 1 == x && building.y == y) {
                    return building;
                }
            }
        }
        return null;
    }

    startBuildingConstruction(type: BuildingType, x: number, y: number) {

    }

}
export { IslandBuilder };
export default Island;