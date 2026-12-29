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
 * Unique identifier for technologies, from `_Tec` in archive/com/Datas.hx
 */
export enum Technology {
    // RACE0
    PARACHUTE = "parachute",
    FORTIFIED_CLOTH = "fortified_cloth",
    SHIELDS = "shields",
    MILITARY_SERVICE = "military_service",
    HELICE = "helice",
    CANON_POWDER = "canon_powder",
    FLEXIBLE_PISTON = "flexible_piston",
    ACIETHER = "aciether",
    NAPALMIEL = "napalmiel",
    RESTORE = "restore",
    VRILLE = "vrille",
    LENS = "lens",
    SEWING_MACHINE = "sewing_machine",
    FERTILIZER = "fertilizer",
    TRACTOR = "tractor",
    BOMBING_TACTIC = "bombing_tactic",
    COMMUNICATION = "communication",
    MARTIAL_LAW = "martial_law",
    STRETCH_SAIL = "stretch_sail",
    GEOLOGY = "geology",
    ASTRONOMY = "astronomy",
    ETHERAL_PROPULSION = "etheral_propulsion",
    ETHERODUC = "etheroduc",
    CUBIC_FUSION = "cubic_fusion",
    ROYAL_CHIMNEY = "royal_chimney",
    VARNISH = "varnish",
    WINCH = "winch",
    PILLAGE = "pillage",
    MISSILE = "missile",
    INVASION = "invasion",
    // RACE1
    DANGREN_HERITAGE = "dangren_heritage",
    ADV_SCULPTOR = "adv_sculptor",
    TRANSLUCID_PAPER = "translucid_paper",
    RAZOR_FIN = "razor_fin",
    PILON = "pilon",
    ETHERAL_FIST = "etheral_fist",
    ZORETH_STONE = "zoreth_stone",
    GRANIT_SKIN = "granit_skin",
    RECYCLE = "recycle",
    FIRE_BREATH = "fire_breath",
    CONCLAVE_AID = "conclave_aid",
    FOSSIL_SEED = "fossil_seed",
    BREEDING = "breeding",
    STAKES = "stakes",
    GRAVEYARD = "graveyard",
    POROUS_MARBLE = "porous_marble",
    STEROID_OAT = "steroid_oat",
    MARTIAL_ART = "martial_art",
    TELESCOPIC_SPEAR = "telescopic_spear",
    HARE_POTION = "hare_potion",
    POISON_CLAWS = "poison_claws",
    HORN_OF_PLENTY = "horn_of_plenty",
    LEVITATION = "levitation",
    DRAGONFLY_TROWEL = "dragonfly_trowel",
    STERILIZING_BATH = "sterilizing_bath",
    DRYAD = "dryad",
    ETHERUPTION = "etheruption",
    GOLEMISSARY = "golemissary",
    LASER_FIREFLY = "laser_firefly",
    ETHERAL_GATE = "etheral_gate",
    // Added later: DIVINE_HARPOON, MISSILE_STRAWMAN and ESCORT are RACE0, the others RACE1
    DIVINE_HARPOON = "divine_harpoon",
    FLEXIBLE_CUIRASS = "flexible_cuirass",
    MISSILE_STRAWMAN = "missile_strawman",
    ARCADIE_FLAME = "arcadie_flame",
    ESCORT = "escort",
}

/**
 * @returns whether the value is a valid building type
 */
export function isBuildingType(value: string): value is BuildingType {
    return (Object.values(BuildingType) as string[]).includes(value);
}

/**
 * @returns whether the value is a valid ship type
 */
export function isShipType(value: string): value is ShipType {
    return (Object.values(ShipType) as string[]).includes(value);
}

/**
 * Tile types
 */
export enum Tile {
    EMPTY = 0,
    DIRT = 1,
    /** Land with an ether geyser: buildings that need an ether source stand here, and only them */
    ETHER = 2,
}

export interface Counter {
    start: number;
    end: number;
}

/**
 * A technology in the research queue. Like a yard item, the counter gives the expected start
 * and end ticks of the first one; for the others start is -1 and end - start the duration.
 */
export interface ResearchInfo {
    technology: Technology;
    progress: number;
    counter: Counter;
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
    /** Why it cannot be ordered now; empty when it can */
    lacks: Lack[];
    /** What it lacks to start now: it can be ordered, and waits in the yard until it has it */
    waits: Lack[];
}

/**
 * A reason why a construction cannot be ordered, or cannot start yet, from `_Lack` in archive/com/Datas.hx.
 * Conditions on the tile (void, taken, geyser) depend on where it is placed and are not listed.
 */
export type Lack =
    | { kind: "building"; building: BuildingType }
    | { kind: "technology"; technology: Technology }
    /** How much of each resource is missing */
    | { kind: "resources"; missing: Cost }
    /** Unique (per player or per island) and already built or planned */
    | { kind: "unique" }
    /** The yard holds MAX_YARD items */
    | { kind: "yardFull" }
    | { kind: "unitLimit" }
    | { kind: "population" };

/**
 * Holds information about a construction in progress
 * TODO(cleanup): better name
 */
export interface DataConstruct {
    /** Names the item in cancel and swap orders */
    id: number;
    type: ShipType | BuildingType;
    counter: Counter;
    /** Started (and paid for); a started item moved down the queue keeps its progress */
    started: boolean;
    /** Started but stopped: the island has nobody, or a required building or technology was lost */
    paused: boolean;
    /** What the head of the yard waits for to start; empty once it is started, and for the items behind it */
    waits: Lack[];
    /** From 0 to 1 */
    progress: number;
    x?: number;
    y?: number;
}

/**
 * What is left of a destroyed building. Drawn on the island; it does not block building.
 */
export interface Ruin {
    type: BuildingType;
    x: number;
    y: number;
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

/** An island grid, ISLAND_GRID_MAX × ISLAND_GRID_MAX, indexed grid[x][y] */
export type Grid = readonly (readonly Tile[])[];

/**
 * @returns whether (x, y) is a valid index in an island grid
 */
export function inGrid(x: number, y: number): boolean {
    return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < ISLAND_GRID_MAX && y < ISLAND_GRID_MAX;
}

/**
 * Safe grid read: out of bounds coordinates are treated as void
 */
export function tileAt(grid: Grid, x: number, y: number): Tile {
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
    race: Race;
    status: PlayerStatus;
    /** Townhalls destroyed */
    frags: number;
    /** Score that grows with everything the player builds (`GamePlay.costToPower`) */
    power: number;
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
        /** The player this view was made for; null for someone who has not joined */
        playerId: number | null;
        /** Players the game waits for before it starts */
        playersMax: number;
        players: PlayerInfo[];
        /** Player ids from first to last, once the game has ended */
        ranking: number[] | null;
        /** What happened in the game, oldest first: research only for the viewer */
        events: GameEvent[];
        islands: IslandInfo[];
        mapWidth: number;
        mapHeight: number;
        playerResources: {
            material: number;
            ether: number;
            /** Units owned or being built, counted against maxUnits */
            units: number;
            maxUnits: number;
            /** Resources earned every cycle by all the player's islands */
            income: { material: number; ether: number };
            /** Researched technologies: they change ship stats */
            technologies: Technology[];
            /** The chance of each target priority of a fleet, by rank, highest first */
            targetPercents: number[];
            /** The research queue: the first item progresses, the others wait */
            research: ResearchInfo[];
            /** Research time multiplier, below 1 when faster */
            researchRate: number;
            /** Researched technologies switched off */
            disabledTechnologies: Technology[];
        };
        /** Fleets in flight the player can see: their own for now */
        travels: TravelInfo[];
        /** Ticks to fly one distance unit at speed 1, for `travelDuration` */
        travelTicksPerUnit: number;
        /** Ticks per unit of research time in the technology table, for `researchTicks` */
        researchTicksPerTime: number;
        /** Tick duration in seconds */
        tickDuration: number;
        /** Ticks per cycle: income and per-cycle effects come on the ticks that are multiples of it */
        cycleTicks: number;
        /** Id of the latest chat message the player can read, null when there is none */
        lastChatId: number | null;
        /** Current time in tick */
        currentTime: number;
        /** Start datetime (in ms) */
        startTime: number;
    };
}

/** A message of a game's event stream (`GET /game/:gid/events`): the game changed */
export interface GameStreamMessage {
    tick: number;
    status: GameStatus;
    /** The game as the stream's player sees it now: what `GET /game/:gid` gives */
    game: GameInfo;
}

export enum IslandNewsKind {
    /** The island lost an inhabitant for lack of food */
    STARVATION = "starvation",
    NEW_BUILDING = "new_building",
    NEW_SHIP = "new_ship",
    /** A player landed a colonist and took the island */
    COLONIZE = "colonize",
    /** A fleet attacked the island */
    ATTACK = "attack",
    /** An Archimortar hit a building of the island */
    ARCHIMORTAR = "archimortar",
    /** The island was razed: its owner lost it */
    DEFEAT = "defeat",
}

interface IslandNewsBase {
    /** Tick at which it happened */
    tick: number;
}

export interface StarvationNews extends IslandNewsBase {
    kind: IslandNewsKind.STARVATION;
}

export interface NewBuildingNews extends IslandNewsBase {
    kind: IslandNewsKind.NEW_BUILDING;
    building: BuildingType;
}

export interface NewShipNews extends IslandNewsBase {
    kind: IslandNewsKind.NEW_SHIP;
    ship: ShipType;
}

export interface ColonizeNews extends IslandNewsBase {
    kind: IslandNewsKind.COLONIZE;
    /** The new owner */
    playerId: number;
}

/**
 * What an attack did (`DataAttack` in archive/com/Datas.hx), shown to both players
 */
export interface AttackSummary {
    /** The full history, `GET /fight/:id`; null when none was kept (Archimortar, or nobody defended) */
    fightId: number | null;
    attackerId: number;
    /** The island's owner, or the first defending player on a free island */
    defenderId: number | null;
    /** Damage done by the attacker's ships to defending ships */
    attackerDamage: number;
    /** Damage done by the defending ships */
    defenderDamage: number;
    /** Damage done by defensive buildings, inhabitants and stakes */
    towerDamage: number;
    attackerLosses: ShipType[];
    defenderLosses: ShipType[];
    /** Damage done to finished buildings */
    buildingDamage: number;
    /** Damage done to buildings under construction */
    yardDamage: number;
    buildingLosses: BuildingType[];
    /** Damage aimed at the inhabitants */
    populationDamage: number;
    populationLosses: number;
}

export interface AttackNews extends IslandNewsBase {
    kind: IslandNewsKind.ATTACK | IslandNewsKind.ARCHIMORTAR;
    attack: AttackSummary;
}

export interface DefeatNews extends IslandNewsBase {
    kind: IslandNewsKind.DEFEAT;
    /** The player who razed the island */
    playerId: number;
    /** The player who lost it */
    ownerId: number;
}

/**
 * Something that happened on an island (`_NewsType` in archive/com/Datas.hx). Its owner sees
 * all of it; attacks, defeats and colonisations are also shown to the players they name.
 */
export type IslandNews = StarvationNews | NewBuildingNews | NewShipNews | ColonizeNews | AttackNews | DefeatNews;

export enum GameEventKind {
    /** A player took an island */
    ISLE_WON = "isle_won",
    /** A player razed an island of another */
    ISLE_RAZED = "isle_razed",
    /** A player destroyed the townhall of another */
    FRAG = "frag",
    /** A player gave up */
    GIVE_UP = "give_up",
    /** A player finished a research */
    SEARCH_DONE = "search_done",
}

/**
 * Something that happened in the game (archive/web/src/GEvent.hx). Research is only shown to its player.
 */
export type GameEvent =
    | { tick: number; kind: GameEventKind.ISLE_WON; playerId: number; islandId: number }
    | { tick: number; kind: GameEventKind.ISLE_RAZED | GameEventKind.FRAG; playerId: number; victimId: number }
    | { tick: number; kind: GameEventKind.GIVE_UP; playerId: number }
    | { tick: number; kind: GameEventKind.SEARCH_DONE; playerId: number; technology: Technology };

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
        /** How far the island sees on the map; 0 for other players' islands */
        view: number;

        grid: Tile[][];
        placedBuildings: PlacedBuilding[];
        ruins: Ruin[];
        /**
         * The tick the buildings and ruins were seen, when the island is out of the viewer's sight and they are
         * what the viewer remembers; null when they are current, or never seen (docs/VISION.md)
         */
        seenAt: number | null;

        events: IslandNews[];
        availableConstructions: ConstructionOrder[];
        yard: DataConstruct[]; /* Construction queue */
        /** When the next inhabitant comes, in ticks, while the island grows; null otherwise, and for other players' islands */
        growth: Counter | null;

        /** One per player with units on the island: every fleet when the viewer can see the island, else only theirs */
        fleets: FleetInfo[];
    };
}

/**
 * Special abilities of ships. Rules from archive/web/src/fight/ (see docs/ROADMAP.md, Combat).
 */
export enum ShipCapacityType {
    /** Attacks before the units without it */
    INITIATIVE,
    /** Extra damage on every attack (n) */
    RAID,
    /** Drops n damage on buildings after the fight */
    BOMB,
    /** n attacks per round */
    MULTI,
    /** Can land on a free island and colonise it */
    COLONIZATION,
    /** Not targeted by defensive buildings */
    STEALTH,
    /** On a defender: cancels the attackers' bombing phase */
    SENTINEL,
    /** Cancels the other side's initiative */
    SCOUT,
    /** Regains 1 life per cycle */
    REGENERATION,
    /** Poisons its target: -1 life per cycle, never below 1 */
    CORROSIVE,
    /** Damage left over after a kill goes to a new target */
    REPARTITION,
    /** The side keeps one target until it dies */
    PACK,
    /** Gives Pack to its whole side */
    AURA,
    /** Adds n% to the fleet's target priorities */
    FLEET_TARGET,
}

/**
 * A ship capacity, with its number for the ones that have one (Multi, Raid, Bomb, FleetTarget)
 */
export interface ShipCapacity {
    kind: ShipCapacityType;
    n: number;
}

/**
 * Lasting effects on a unit (`ShipStatus` in archive/com/Datas.hx)
 */
export enum ShipStatus {
    /** -1 life per cycle, never below 1 */
    POISON = "poison",
    /** Half speed until cured */
    PARASITE = "parasite",
}

/**
 * Attributes a travelling fleet carries (`_FleetAttribute` in archive/com/Datas.hx)
 */
export enum FleetAttribute {
    /** Hoplites and Goliaths attacking alone do double damage */
    GOLEMISSARY = "golemissary",
    /** Sent from an island with a Golem launcher: Hoplites and Goliaths are faster and fly farther, one way */
    LAUNCHED = "launched",
}

/**
 * A ship as a client sees it. Its stats are derived from the tables, its owner's
 * technologies and its travel (`effectiveShipStats`).
 */
export interface UnitInfo {
    id: number;
    type: ShipType;
    life: number;
    maxLife: number;
    power: number;
    armor: number;
    speed: number;
    range: number;
    capacities: ShipCapacity[];
    status: ShipStatus[];
}

/**
 * The units of one player on an island
 */
export interface FleetInfo {
    ownerId: number;
    units: UnitInfo[];
}

/**
 * A fleet in flight. The current leg goes from island `startId` to `destId` during `move`
 * (start and end ticks); the fleet is drawn in between.
 */
export interface TravelInfo {
    id: number;
    ownerId: number;
    units: UnitInfo[];
    /** Where it was sent from, and where it goes back */
    originId: number;
    startId: number;
    destId: number;
    move: Counter;
    /** On its way back to `originId`: it cannot be cancelled */
    isReturning: boolean;
    options: TravelOptions;
    attributes: FleetAttribute[];
}

/**
 * What a travelling fleet does when it arrives (`FleetStatus` in archive/com/Datas.hx)
 */
export interface TravelOptions {
    /**
     * One way ("aller simple"): the fleet comes back if the island is occupied. Otherwise
     * ("aller retour") it comes back too, then leaves again, while the island is occupied.
     */
    oneShot: boolean;
    /** A colonist lands on the destination if nobody holds it */
    autoColonize: boolean;
    /** Building categories to hit first, in order (used by the fights) */
    priorities: BuildingCategory[];
}

/**
 * Bounding box of the non-void tiles of an island grid
 */
export function getMinMaxGrid(grid: Grid): { min: { x: number; y: number }; max: { x: number; y: number } } {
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

export function getGridCenterTile(grid: Grid): { x: number; y: number } {
    const { min, max } = getMinMaxGrid(grid);
    return { x: Math.floor((min.x + max.x) / 2), y: Math.floor((min.y + max.y) / 2) };
}

/**
 * A chat message (`DataMsg` in archive/com/Datas.hx). The channel is a bitmask of player ids: bit `1 << id` is
 * set for each player who can read it, the sender included.
 */
export interface ChatMessage {
    /** Increasing in its game */
    id: number;
    /** The sender's player id */
    from: number;
    channel: number;
    text: string;
    /** When it was sent, as a timestamp in ms */
    time: number;
}

/** Names given to generated islands, from the original game */
export const ISLAND_NAMES: readonly string[] = [
    "Ile du Sucre",
    "Ile de la Félicité",
    "Ile Bleue",
    "Ile de Monsegor",
    "Ile du Billot",
    "Ile Oubliée",
    "Ile de Sole",
    "Ile aux Mangues",
    "Ile du Buselier",
    "Ile Sanctive",
    "Ile Alizée",
    "Ile de Grive",
    "Ile de Poque",
    "Ile de Caushmesh",
    "Ile du Comte d'If",
    "Ile Morte",
    "Ile du Muguet",
    "Ile Doctevine",
    "Ile de Forcether",
    "Ile d'Archibald",
    "Îlot des Damnés",
    "Ile Francis",
    "Ile de Crèche",
    "Ile Yogurtine",
];
