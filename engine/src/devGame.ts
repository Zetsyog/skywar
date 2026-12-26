import {
    BuildingType,
    buildingFootprint,
    buildingSize,
    getBuildingDef,
    getShipDef,
    ISLAND_GRID_MAX,
    mapDistance,
    Race,
    ShipType,
} from "@skywar/common";
import { getIsland } from "./game.ts";
import { addPower } from "./player.ts";
import { addShipToIsland, checkBuildingPlacement, joinGame, placeFinishedBuilding, settle } from "./rules/index.ts";
import type { Game, Island, Player } from "./state.ts";

/**
 * @returns a tile where the player may put a townhall on the island, outside its 3×3 centre
 * (the end-to-end tests build there), or null when there is none
 */
function townhallTile(game: Game, player: Player, island: Island): { x: number; y: number } | null {
    for (let x = 0; x < ISLAND_GRID_MAX; x++) {
        for (let y = 0; y < ISLAND_GRID_MAX; y++) {
            const covers = buildingFootprint(x, y, buildingSize(BuildingType.TOWNHALL));
            if (covers.some((t) => t.x >= 11 && t.x <= 13 && t.y >= 11 && t.y <= 13)) continue;
            if (checkBuildingPlacement(game, player, island, BuildingType.TOWNHALL, x, y) === null) return { x, y };
        }
    }
    return null;
}

/** The tiles of an island grid, from its centre outward: buildings put in this order gather like a town */
const TILES_FROM_CENTRE: readonly { x: number; y: number }[] = Array.from(
    { length: ISLAND_GRID_MAX * ISLAND_GRID_MAX },
    (_, i) => ({ x: Math.floor(i / ISLAND_GRID_MAX), y: i % ISLAND_GRID_MAX }),
).sort((a, b) => Math.hypot(a.x - 12, a.y - 12) - Math.hypot(b.x - 12, b.y - 12));

/**
 * @returns the tile closest to the centre where the player may put the building, outside the 3×3 centre,
 * or null when there is none
 */
function centralTile(game: Game, player: Player, island: Island, type: BuildingType): { x: number; y: number } | null {
    return (
        TILES_FROM_CENTRE.find(({ x, y }) => {
            const covers = buildingFootprint(x, y, buildingSize(type));
            if (covers.some((t) => t.x >= 11 && t.x <= 13 && t.y >= 11 && t.y <= 13)) return false;
            return checkBuildingPlacement(game, player, island, type, x, y) === null;
        }) ?? null
    );
}

/** What the fake players of a dev game have built, besides their townhall */
const DEV_RIVAL_BUILDINGS: readonly BuildingType[] = [
    BuildingType.FIELD,
    BuildingType.QUARRY,
    BuildingType.WEAVER,
    BuildingType.WINDMILL,
    BuildingType.WORKSHOP,
    BuildingType.BARRACKS,
    BuildingType.SCHOOL,
    BuildingType.WATCH_TOWER,
    BuildingType.CANON,
];

/**
 * The fleet of each fake player of a dev game, as [type, count]. A ship counts as its population cost against
 * the unit limit: each fleet stays within a townhall's 20.
 */
const DEV_RIVAL_FLEETS: readonly (readonly [ShipType, number])[][] = [
    [
        [ShipType.APICOPTER, 6],
        [ShipType.DRAKKAR, 4],
        [ShipType.BALLOON, 1],
    ],
    [
        [ShipType.APICOPTER, 4],
        [ShipType.HARPIE, 4],
        [ShipType.BOMBER, 4],
    ],
    [
        [ShipType.DRAKKAR, 4],
        [ShipType.ATLAS, 2],
        [ShipType.MIRE, 2],
    ],
    [
        [ShipType.APICOPTER, 4],
        [ShipType.CONDOR, 4],
        [ShipType.DRAKKAR, 4],
    ],
];

/**
 * Give a fake player of a dev game finished buildings and a fleet on their island, as if they had played a
 * while; their power grows as if they had built them
 */
function equipDevRival(game: Game, player: Player, island: Island) {
    const types = DEV_RIVAL_BUILDINGS.slice(0, DEV_RIVAL_BUILDINGS.length - (player.id % 3));
    for (const type of types) {
        const tile = centralTile(game, player, island, type);
        const def = getBuildingDef(type);
        if (!tile || !def) continue;
        placeFinishedBuilding(game, island, type, tile.x, tile.y);
        addPower(player, def.cost);
    }
    const fleet = DEV_RIVAL_FLEETS[(player.id - 1) % DEV_RIVAL_FLEETS.length] ?? [];
    for (const [type, count] of fleet) {
        const def = getShipDef(type);
        for (let i = 0; i < count; i++) {
            addShipToIsland(game, island, type);
            if (def) addPower(player, def.cost);
        }
    }
}

/**
 * Dev-only bootstrap, through the same rules as a real game: fake players join and settle,
 * player 0 on island 0 and the others on the islands farthest from it (so the ones near
 * player 0 stay free), which starts the game. Player 0 gets a fleet and a colonist; the
 * others get buildings and a fleet, so their islands have something to look at and attack.
 */
export function seedDevGame(game: Game) {
    const home = getIsland(game, 0);
    if (!home) throw new Error("the world has no island 0");
    const byDistance = game.islands
        .filter((i) => i !== home)
        .sort((a, b) => mapDistance(b, home) - mapDistance(a, home));
    const starts = [home, ...byDistance];
    for (let i = 0; i < game.config.PLAYERS_MAX; i++) {
        const player = joinGame(game, `Player ${i.toString()}`, Race.RACE0);
        const island = starts.find((s) => s.ownerId === null && townhallTile(game, player, s) !== null);
        const tile = island && townhallTile(game, player, island);
        if (!island || !tile) throw new Error("no island left to settle a dev player on");
        settle(game, player.id, island.id, tile.x, tile.y);
        if (player.id > 0) equipDevRival(game, player, island);
    }
    // 11 units, fewer than a townhall's unit limit (20), so ships can be built.
    // The Balloon can colonise a free island.
    for (let i = 0; i < 10; i++) addShipToIsland(game, home, ShipType.APICOPTER);
    addShipToIsland(game, home, ShipType.BALLOON);
}
