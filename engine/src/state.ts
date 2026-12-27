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
    ChatMessage,
    BuildingType,
    Cost,
    FightBuilding,
    FightEvent,
    FightUnit,
    FleetAttribute,
    GameEvent,
    GameStatus,
    IslandNews,
    PlacedBuilding,
    PlayerStatus,
    Race,
    Ruin,
    ShipStatus,
    ShipType,
    Technology,
    Tile,
    TravelOptions,
} from "@skywar/common";

export interface GameConfig {
    /** Tick duration in seconds */
    TICK_DURATION: number;

    /** Ticks per time unit: durations from the tables are multiplied by it */
    TIME_FACTOR: number;
    /** Length of a cycle (income, per-cycle effects) in time units */
    TIME_UNITS_PER_CYCLE: number;
    BUILDING_BTIME_RATIO: number;
    SHIP_BTIME_RATIO: number;
    TRAVEL_TIME_RATIO: number;
    SEARCH_TIME_RATIO: number;
    POPULATION_GROW_TIME_RATIO: number;

    START_MATERIAL: number;
    START_ETHER: number;
    /** Players a game waits for before it starts (the original's `_plMax`) */
    PLAYERS_MAX: number;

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
        TIME_UNITS_PER_CYCLE: 10,
        BUILDING_BTIME_RATIO: 1.0,
        SHIP_BTIME_RATIO: 1.0,
        TRAVEL_TIME_RATIO: 3,
        SEARCH_TIME_RATIO: 1.0,
        POPULATION_GROW_TIME_RATIO: 1.0,
        START_MATERIAL: 100,
        START_ETHER: 30,
        PLAYERS_MAX: 5,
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
    /**
     * Score added to by everything the player finishes (`GamePlay.costToPower`).
     * Stored: it never goes down, even when what was built is destroyed.
     */
    power: number;
    /** Townhalls of other players destroyed */
    frags: number;
    /** Researched technologies */
    technologies: Technology[];
    /** Researched technologies switched off (only ESCORT can be) */
    disabledTechnologies: Technology[];
    /** Research queue: the head progresses */
    research: Research[];
    /** Research orders saved for later games (`TecModel`) */
    researchModels: ResearchModel[];
    /** The last view the player had of each island they do not own, by island id (`rules/vision.ts`) */
    memory: Record<number, IslandMemory>;
}

/** What a player saw of an island, and when: shown while it is out of their sight */
export interface IslandMemory {
    /** The tick it was seen */
    tick: number;
    placedBuildings: PlacedBuilding[];
    ruins: Ruin[];
}

/** A technology in the research queue (`DataResearch`) */
export interface Research {
    technology: Technology;
    /** From 0 to 1 */
    progress: number;
}

/** A saved research order (`TecModel` in archive/com/Datas.hx) */
export interface ResearchModel {
    name: string;
    technologies: Technology[];
}

/**
 * A ship. Its stats are not stored: they come from the tables and its owner's
 * technologies (`unitStats`), so a technology applies at once to every unit.
 */
export interface Unit {
    /** Unique in its game */
    id: number;
    type: ShipType;
    life: number;
    /** A list rather than the original's bitmask (`DataShip._status`), to be readable in a save */
    status: ShipStatus[];
}

export interface Fleet {
    ownerId: number;
    units: Unit[];
    /**
     * Set when a continuous attack stays on an island it did not take: the fleet fights
     * again every cycle while someone else holds the island
     */
    siege?: TravelOptions;
}

/**
 * A fleet flying between two islands (`db.Travel`, `DataTravel` in archive/com/Datas.hx).
 * Its units are in no island fleet while it flies.
 */
export interface Travel {
    /** Unique in its game */
    id: number;
    ownerId: number;
    units: Unit[];
    /** Island the fleet was sent from: where it goes back when it turns back */
    originId: number;
    /** The current leg goes from startId to destId, from startTick to endTick */
    startId: number;
    destId: number;
    startTick: number;
    endTick: number;
    /** On its way back to the origin: it cannot be cancelled */
    isReturning: boolean;
    options: TravelOptions;
    attributes: FleetAttribute[];
}

interface ProductionBase {
    /** Unique in the game: orders name the item by it, since its place in the yard changes as items finish */
    id: number;
    /** Whether it has started (and been paid for); false while waiting in the queue */
    started: boolean;
    /** From 0 to 1. A ship at 1 waits for enough population to be finished */
    progress: number;
    /** Resources are paid when the production starts, population when a ship is finished */
    cost: Cost;
}

export interface BuildingProduction extends ProductionBase {
    kind: "building";
    type: BuildingType;
    x: number;
    y: number;
    /** Life lost to attacks while under construction: its life is what the progress gives, minus this */
    damage?: number;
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
    /** What is left of destroyed buildings */
    ruins: Ruin[];
    /** Ships stationed on the island: at most one fleet per player, never an empty one */
    fleets: Fleet[];
    population: number;
    /** Tick of the last population change (growth, starvation or colonisation) */
    lastPopulationGainTick: number;
    /** What happened on the island, oldest first */
    news: IslandNews[];
}

/**
 * The full history of a fight (`db.Fight`, `DataFight` in archive/com/Datas.hx), kept for the fight report
 */
export interface FightRecord {
    /** Unique in its game */
    id: number;
    tick: number;
    islandId: number;
    attackerId: number;
    defenderId: number | null;
    units: FightUnit[];
    buildings: FightBuilding[];
    history: FightEvent[];
}

/**
 * The version of the shape of Game. Bump it with any change a saved game would not fit (a field added, removed or
 * changed), so a server never restores a state it cannot read.
 */
export const STATE_VERSION = 1;

export interface Game {
    /** Unique id in the manager */
    id: number;
    seed: string;
    config: GameConfig;
    /** State of the game's random generator; use it through withRng() */
    rngState: seedrandom.State.Arc4;
    status: GameStatus;
    /** Timestamp (ms) of tick 0, set by the host when the game starts (0 until then): tick n is due n ticks later */
    startTime: number;
    mapWidth: number;
    mapHeight: number;
    /** Current tick */
    currentTime: number;
    nextUnitId: number;
    nextBuildingId: number;
    nextProductionId: number;
    nextTravelId: number;
    nextFightId: number;
    nextChatId: number;
    players: Player[];
    islands: Island[];
    travels: Travel[];
    /** What happened in the game, oldest first */
    events: GameEvent[];
    /**
     * The records the last order or tick made, for the host to move to the game's history (`takeRecords`): they
     * only grow, so they are kept out of the state, which stays the same size
     */
    outbox: GameRecords;
}

/** The records of a game that only grow: its chat messages and fights, oldest first */
export interface GameRecords {
    chat: ChatMessage[];
    fights: FightRecord[];
}
