import type { ResourceObject } from "ts-json-api";

/**
 * Unique identifier for buildings
 */
export enum BuildingType {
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
}

export enum BuildingCategory {
    RESOURCE,
    FOOD,
    CONSTRUCTION,
    TECHNO,
    DEFENSE,
    POPULATION,
    MAIN,
    SPECIAL,
}

/**
 * Unique identifier for ships
 */
export enum ShipType {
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

/**
 * A construction is an object that can be produced by an island
 * Either a ship or a building
 */
export namespace Construction {
    /**
     * @param value
     * @returns whether the value is a valid building type
     */
    export function isBuilding(value: string): value is BuildingType {
        return Object.values(BuildingType).includes(value as BuildingType);
    }

    /**
     *
     * @param value
     * @returns whether the value is a valid ship type
     */
    export function isShip(value: string): value is ShipType {
        return Object.values(ShipType).includes(value as ShipType);
    }

    /**
     * A big building is a building that takes 2 tiles on the island
     * when placed
     * @param value
     * @returns whether the value is a big building
     */
    export function isBig(value: BuildingType): boolean {
        switch (value) {
            case BuildingType.TOWNHALL:
            case BuildingType.QUARRY:
            case BuildingType.FIELD:
            case BuildingType.UNIVERSITY:
            case BuildingType.LABORATORY:
            case BuildingType.FACTORY:
            case BuildingType.ARCHIMORTAR:
            case BuildingType.FORT:
                return true;
            // TODO race1
        }
        return false;
    }
}

/**
 * Tile types
 */
export enum Tile {
    EMPTY = 0,
    DIRT = 1,
}

export interface Counter {
    start: number;
    end: number;
}

/**
 * A construction order is an object that holds information about
 * a construction.
 * It can be sent to the server to add a construction to the queue
 * It is not a construction itself or a construction in progress (or inqueue)
 */
export interface ConstructionOrder {
    type: ShipType | BuildingType;
    cost: Cost;
    timeCost: number;
    inQueue: number;
}

/**
 * Holds information about a construction in progress
 * TODO: better name
 */
export interface DataConstruct {
    type: ShipType | BuildingType;
    counter: Counter;
    x?: number;
    y?: number;
}

/**
 * A placed building is a building that has been placed on an island
 * It can be a building in construction or a building already built
 */
export interface PlacedBuilding {
    type: BuildingType;
    size: number;
    x: number;
    y: number;
    id: number;
    life: number;
    maxLife: number;
    progress: number;
}

export const ISLAND_GRID_MAX = 40;

/**
 * @returns whether (x, y) is a valid index in an island grid
 */
export function inGrid(x: number, y: number): boolean {
    return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < ISLAND_GRID_MAX && y < ISLAND_GRID_MAX;
}

/**
 * Safe grid read: out of bounds coordinates are treated as void
 */
export function tileAt(grid: number[][], x: number, y: number): Tile {
    if (!inGrid(x, y)) return Tile.EMPTY;
    return grid[x]?.[y] ?? Tile.EMPTY;
}

/**
 * Tiles covered by a building whose anchor is (x, y).
 * Size 2 buildings extend towards x+1 and y-1.
 */
export function buildingFootprint(x: number, y: number, size: number): { x: number; y: number }[] {
    if (size === 2) {
        return [
            { x, y },
            { x: x + 1, y: y - 1 },
            { x, y: y - 1 },
            { x: x + 1, y },
        ];
    }
    return [{ x, y }];
}

export enum Race {
    RACE0 = "race0", // skatch
    RACE1 = "race1", // dangren
}

/**
 * Cost of a construction
 * This is required to start a construction
 */
export interface Cost {
    material: number;
    ether: number;
    population: number;
}

/**
 * Status of a player
 */
export enum PlayerStatus {
    ALIVE,
    DEAD,
    ABANDON,
}

/**
 * Status of a game
 */
export enum GameStatus {
    INSTALL,
    WAIT, // wait for players to choose their first island
    PLAY, // game is running
    END, // game is finished
}

export interface PlayerInfo {
    id: number;
    name: string;
    status: PlayerStatus;
}

/**
 * Information about a game
 * Can be queried from the server
 */
export interface GameInfo extends ResourceObject {
    type: "games";
    id: string;
    attributes: {
        status: GameStatus;
        players: PlayerInfo[];
        islands: IslandInfo[];
        mapWidth: number;
        mapHeight: number;
        playerResources: {
            material: number;
            ether: number;
        };
        /** Tick duration in seconds */
        tickDuration: number;
        /** Current time in tick */
        currentTime: number;
        /** Start datetime (in ms) */
        startTime: number;
    };
}

/**
 * Information about an island
 * Can be queried from the server
 */
export interface IslandInfo extends ResourceObject {
    type: "islands";
    id: string;
    attributes: {
        x: number;
        y: number;
        owner: PlayerInfo | null;
        name: string;
        population: number;
        food: number;
        attack: number;
        defense: number;

        grid: number[][];
        placedBuildings: PlacedBuilding[];

        events: string[];
        availableConstructions: ConstructionOrder[];
        yard: DataConstruct[]; /* Construction queue */

        fleet: Fleet | null;
    };
}

/**
 * List of capacities unique id that a ship can have
 */
export enum ShipCapacityType {
    Init,
    Raid,
    Bomb,
    Multi,
    Colonization,
    Stealth, // Ne prend pas les degats des batiments ( canon etc. )
    Sentinelle, // Si un vaisseau d�fenseur poss�de la capacit� sentinelle au debut ed la phase de bombardement celle-ci est annul�e.
    Scout, // TODO: éclaireur ?
    Regeneration, // Regagne 1 pt de vie par cycle
    Corrosive, // Perte d'un point de vie par cycle jusqu'� 1pt (par de mort)
    Repartition, // Fight.hx si plus de d�g�ts que n�cessaire � la destruction d'une cible, choisir nouvelle cible
    Pack, // Capacit� meute ?
    Aura, // Donne meute
    FleetTarget, // Nouvelle cible possible pour la flotte
}

/**
 * Ship capacity holds the capacity type
 * and an optional number (for multi, raid, bomb)
 */
export interface ShipCapacity {
    kind: ShipCapacityType;
    n: number;
}
// export namespace ShipCapacity {
//     export interface Raid {
//         kind: ShipCapacity.Raid;
//         n: number;
//     }
//     export interface Bomb {
//         kind: ShipCapacity.Bomb;
//         n: number;
//     }
//     export interface Multi {
//         kind: ShipCapacity.Multi;
//         n: number;
//     }

//     export interface Aura {
//         kind: ShipCapacity.Aura;
//         sc: ShipCapacity;
//     }

//     export interface FleetTarget {
//         kind: ShipCapacity.FleetTarget;
//         n: number;
//     }
// }
/**
 * Represents a ship that has been built
 * TODO: update built ships when logic is updated (new techno, new building, etc.)
 */
export class Unit {
    id: number;
    type: ShipType;
    life: number = 0;
    maxLife: number = 0;
    power: number = 0;
    armor: number = 0;
    speed: number = 0;
    range: number = 0;

    constructor(id: number, type: ShipType) {
        this.id = id;
        this.type = type;
    }
}

/**
 * Represents a group of Unit
 * They are owned by a player
 * They can be moved around
 * A fleet is either on an island or traveling
 * from an island to another
 */
export class Fleet {
    owner_id: number;
    units: Unit[];

    constructor(owner_id: number) {
        this.owner_id = owner_id;
        this.units = [];
    }
}

export enum MissionType {
    ONE_WAY, // go to destination and go back if occupied
    ROUND, // go to destination till death or destination no longer occupied
    AUTO_DROP, // if a ship can colonize, try to colonize
}

/**
 * A mission is a fleet that is moving to a destination
 */
export interface Mission {
    id: string;
    fleet: Fleet;
    target: IslandInfo;
    type: MissionType;
    startTick: number;
    endTick: number;
}

/**
 * Bounding box of the non-void tiles of an island grid
 */
export function getMinMaxGrid(grid: number[][]): { min: { x: number; y: number }; max: { x: number; y: number } } {
    const min = { x: ISLAND_GRID_MAX, y: ISLAND_GRID_MAX };
    const max = { x: 0, y: 0 };
    for (let x = 0; x < ISLAND_GRID_MAX; x++) {
        for (let y = 0; y < ISLAND_GRID_MAX; y++) {
            if (tileAt(grid, x, y) !== Tile.EMPTY) {
                min.x = Math.min(min.x, x);
                max.x = Math.max(max.x, x);
                min.y = Math.min(min.y, y);
                max.y = Math.max(max.y, y);
            }
        }
    }
    return { min, max };
}

export function getGridCenterTile(grid: number[][]): { x: number; y: number } {
    const { min, max } = getMinMaxGrid(grid);
    return { x: Math.floor((min.x + max.x) / 2), y: Math.floor((min.y + max.y) / 2) };
}
