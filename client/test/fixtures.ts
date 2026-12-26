import {
    effectiveShipStats,
    GameStatus,
    getShipDef,
    ISLAND_GRID_MAX,
    PlayerStatus,
    Race,
    Tile,
    type DataConstruct,
    type GameInfo,
    type IslandInfo,
    type PlayerInfo,
    type ShipType,
    type UnitInfo,
} from "@skywar/common";

export const PLAYER: PlayerInfo = {
    id: 0,
    name: "Tester",
    race: Race.RACE0,
    status: PlayerStatus.ALIVE,
    frags: 0,
    power: 0,
};

/** A grid whose 3×3 centre is land */
export function smallGrid(): Tile[][] {
    const grid = Array.from({ length: ISLAND_GRID_MAX }, () => Array<Tile>(ISLAND_GRID_MAX).fill(Tile.EMPTY));
    for (let x = 11; x < 14; x++) for (let y = 11; y < 14; y++) grid[x]![y] = Tile.DIRT;
    return grid;
}

export function islandInfo(attributes: Partial<IslandInfo["attributes"]> = {}, id = "0"): IslandInfo {
    return {
        type: "islands",
        id,
        attributes: {
            name: "Ile du Test",
            x: 100,
            y: 100,
            owner: PLAYER,
            population: 3,
            food: 5,
            attack: 1,
            defense: 2,
            view: 100,
            grid: smallGrid(),
            placedBuildings: [],
            ruins: [],
            events: [],
            availableConstructions: [],
            yard: [],
            growth: null,
            seenAt: null,
            fleets: [],
            ...attributes,
        },
    };
}

export function gameInfo(attributes: Partial<GameInfo["attributes"]> = {}): GameInfo {
    return {
        type: "games",
        id: "0",
        attributes: {
            status: GameStatus.PLAY,
            playerId: PLAYER.id,
            playersMax: 1,
            players: [PLAYER],
            ranking: null,
            events: [],
            islands: [islandInfo()],
            mapWidth: 800,
            mapHeight: 500,
            playerResources: {
                material: 120,
                ether: 45,
                units: 3,
                maxUnits: 20,
                income: { material: 7, ether: 1 },
                technologies: [],
                targetPercents: [],
                research: [],
                researchRate: 1,
                disabledTechnologies: [],
                researchModels: [],
            },
            travels: [],
            travelTicksPerUnit: 30,
            researchTicksPerTime: 1,
            tickDuration: 5,
            cycleTicks: 1,
            lastChatId: null,
            currentTime: 0,
            startTime: 1_000_000,
            ...attributes,
        },
    };
}

let nextConstructId = 0;

/** A yard item with a new id: started ones have a counter from tick 0, queued ones start at -1 */
export function construct(type: DataConstruct["type"], attributes: Partial<DataConstruct> = {}): DataConstruct {
    const started = attributes.started ?? false;
    return {
        id: nextConstructId++,
        type,
        counter: started ? { start: 0, end: 30 } : { start: -1, end: 29 },
        started,
        paused: false,
        progress: 0,
        ...attributes,
    };
}

/** A unit with the table stats of its type and no technology */
export function unitInfo(id: number, type: ShipType, attributes: Partial<UnitInfo> = {}): UnitInfo {
    const def = getShipDef(type);
    if (!def) throw new Error(`no table entry for ${type}`);
    const stats = effectiveShipStats(def, []);
    return { id, type, life: stats.maxLife, status: [], ...stats, ...attributes };
}
