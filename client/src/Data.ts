export enum Building {
    // RACE0
    TOWNHALL = "townhall",
    QUARRY = "quarry",
    FIELD = "field",
    WEAVER = "weaver",
    WORKSHOP = "workshop",
    PUMP = "pump",
    BARRACKS = "barracks",
    WATCH_TOWER = "watch_tower",
    SCHOOL = "school",
    UNIVERSITY = "university",
    LABORATORY = "laboratory",
    FARM = "farm",
    WINDMILL = "windmill",
    CANON = "canon",
    FIRE_STATION = "fire_station",
    FACTORY = "factory",
    YELLER = "yeller",
    ARCHIMORTAR = "archimortar",
    FOUNDRY = "foundry",
    BUNKER = "bunker",
    ARCHITECT = "architect",
    FORT = "fort",
    // RACE1
    TEMPLE = "temple",
    FOUNTAIN = "fountain",
    CORN = "corn",
    MENHIR = "menhir",
    HUT = "hut",
    SCULPTOR = "sculptor",
    GARDENER = "gardener",
    HOT_SPRING = "hot_spring",
    DOJO = "dojo",
    GOLEM = "golem",
    FOREST = "forest",
    MINE = "mine",
    CAULDRON = "cauldron",
    STONE_FORGE = "stone_forge",
    SHRINE = "shrine",
    FLOWERS = "flowers",
    PURIFICATION_TANK = "purification_tank",
    ORB = "orb",
    SPRAYER = "sprayer",
    SOURCE = "source",
    MAGIC_TREE = "magic_tree",
    GOLEM_LAUNCHER = "golem_launcher",
};

export enum Ship {
    // RACE0
    APICOPTER = "apicopter",
    DRAKKAR = "drakkar",
    BALLOON = "balloon",
    BOMBER = "bomber",
    HARPIE = "harpie",
    MIRE = "mire",
    CONDOR = "condor",
    ATLAS = "atlas",
    GHOST = "ghost",
    GAIA = "gaia",
    // RACE1
    TURTLE = "turtle",
    FISH = "fish",
    HOPLITE = "hoplite",
    HIPPOCAMP = "hippocamp",
    SNAIL = "snail",
    GIANT_TURTLE = "giant_turtle",
    SQUID = "squid",
    DRAGON = "dragon",
    GOLIATH = "goliath",
    SKYWALKER = "skywalker",
}

export enum Tile {
    EMPTY = 0,
    DIRT = 1
}


export interface Counter {
    start: number;
    end: number;
}

export interface ConstructionOrder {
    type: Ship | Building;
    materialCost: number;
    etherCost: number;
    populationCost: number;
    timeCost: number;
    inQueue: number;
}

export interface DataConstruct {
    type: Ship | Building;
    counter: Counter;
    progress: number;
}

export interface PlacedBuilding {
    type: Building;
    x: number;
    y: number;
}

export const ISLAND_GRID_MAX = 40;

export interface IslandGeneratorOptions {
    seed: number;
    centerMin: number;
    centerMax: number;
}

export const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];


export function generateIslandGrid(options: IslandGeneratorOptions = {
    centerMin: 11,
    centerMax: 14,
    seed: Math.floor(Math.random() * 10000000)
}): number[][] {
    function isIn(x: number, y: number): boolean {
        var ec = 9;
        if (x + y < 20) ec -= 20 - (x + y);
        return x + y > 13 && x - y < ec && x - y > -ec && x + y < 34;

    }

    function randInt(max: number): number {
        return Math.floor(Math.random() * max);
    }

    function randomPos(): { x: number, y: number } {
        while (true) {
            var x = randInt(ISLAND_GRID_MAX);
            var y = randInt(ISLAND_GRID_MAX);
            if (isIn(x, y)) return { x: x, y: y };
        }
        return null;
    }

    let type = randInt(3);

    let landSize = 47 - type * 8;
    let near: number[][] = [];
    let grid: number[][] = [];
    let list = [];

    // init grid
    for (let i = 0; i < ISLAND_GRID_MAX; i++) {
        grid[i] = [];
        for (let j = 0; j < ISLAND_GRID_MAX; j++) {
            grid[i][j] = Tile.EMPTY;
        }
    }

    let first = [];
    for (let x = options.centerMin; x < options.centerMax; x++) {
        for (let y = options.centerMin; y < options.centerMax; y++) {
            first.push([x, y]);
        }
    }

    let side = 4.0;

    // FILL
    while (landSize > 0) {
        let p: number[];
        if (first.length > 0) {
            p = first.pop();
        } else {
            let index = randInt(near.length);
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
                if (grid[nx][ny] == 0 && isIn(nx, ny)) {
                    near.push([nx, ny]);
                }
            });

            // NEW FOYER
            if (randInt(2) == 0 && (landSize == 30 || landSize == 45 || landSize == 50)) {
                let p = randomPos();
                near.push([p.x, p.y]);
            }

        }
    }

    return grid;

}