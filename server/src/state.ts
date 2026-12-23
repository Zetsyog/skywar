/**
 * Game state. Everything here is plain data: no classes, no cycles, objects
 * refer to each other by id. A game can be saved with JSON.stringify and
 * restored with JSON.parse.
 *
 * Values derived from the state (island food, available constructions...)
 * are not stored: the rules compute them when needed.
 */
import type seedrandom from "seedrandom";
import type {
    BuildingType,
    Cost,
    GameStatus,
    PlacedBuilding,
    PlayerStatus,
    Race,
    ShipType,
    Tile,
    Unit,
} from "@skywar/common";

export interface GameConfig {
    /** Tick duration in seconds */
    TICK_DURATION: number;

    TIME_FACTOR: number;
    BUILDING_BTIME_RATIO: number;
    SHIP_BTIME_RATIO: number;
    TRAVEL_TIME_RATIO: number;
    SEARCH_TIME_RATIO: number;
    POPULATION_GROW_TIME_RATIO: number;

    START_MATERIAL: number;
    START_ETHER: number;

    MAX_UNITS: number;
    MAX_RESOURCE: number;

    FOOD_STARVATION_LIMIT: number;

    MAX_ISLANDS: number;
    WORLD_WIDTH: number;
    WORLD_HEIGHT: number;
    INTER_BH: number;
}

export function createConfig(overrides: Partial<GameConfig> = {}): GameConfig {
    return {
        TICK_DURATION: 60,
        TIME_FACTOR: 1,
        BUILDING_BTIME_RATIO: 1.0,
        SHIP_BTIME_RATIO: 1.0,
        TRAVEL_TIME_RATIO: 1.0,
        SEARCH_TIME_RATIO: 1.0,
        POPULATION_GROW_TIME_RATIO: 1.0,
        START_MATERIAL: 100,
        START_ETHER: 30,
        MAX_UNITS: 99,
        MAX_RESOURCE: 9999,
        FOOD_STARVATION_LIMIT: 2,
        MAX_ISLANDS: 8,
        WORLD_WIDTH: 800,
        WORLD_HEIGHT: 500,
        INTER_BH: 50,
        ...overrides,
    };
}

export interface Player {
    /** Unique in its game */
    id: number;
    name: string;
    race: Race;
    status: PlayerStatus;
    material: number;
    ether: number;
    maxUnit: number;
    researchBonus: number;
}

export interface Fleet {
    ownerId: number;
    units: Unit[];
}

interface ProductionBase {
    /** Duration in ticks */
    duration: number;
    /** Tick at which the production started, -1 while waiting in the queue */
    start: number;
    /** Paid when the production starts */
    cost: Cost;
}

export interface BuildingProduction extends ProductionBase {
    kind: "building";
    type: BuildingType;
    x: number;
    y: number;
}

export interface ShipProduction extends ProductionBase {
    kind: "ship";
    type: ShipType;
}

/** An item of an island's build queue (the "yard") */
export type Production = BuildingProduction | ShipProduction;

export interface Island {
    /** Unique in its game */
    id: number;
    seed: string;
    name: string;
    /** Position on the world map */
    x: number;
    y: number;
    ownerId: number | null;
    /** ISLAND_GRID_MAX × ISLAND_GRID_MAX, indexed grid[x][y] */
    grid: Tile[][];
    /** Build queue; the head item is the one in progress */
    yard: Production[];
    /** Finished buildings and buildings under construction */
    placedBuildings: PlacedBuilding[];
    /** Ships stationed on the island */
    fleet: Fleet | null;
    population: number;
    /** Tick of the last population change (growth or colonisation) */
    lastPopulationGainTick: number;
}

export interface Game {
    /** Unique id in the manager */
    id: number;
    seed: string;
    config: GameConfig;
    /** State of the game's random generator; use it through withRng() */
    rngState: seedrandom.State.Arc4;
    status: GameStatus;
    /** Timestamp (ms) of the first tick */
    startTime: number;
    mapWidth: number;
    mapHeight: number;
    /** Current tick */
    currentTime: number;
    nextUnitId: number;
    nextBuildingId: number;
    players: Player[];
    islands: Island[];
}
