/**
 * What each player is allowed to see. Turns the game state into the
 * documents sent to clients (types from @skywar/common). Fog of war belongs here.
 */
import type { DataConstruct, Fleet, GameInfo, IslandInfo, PlayerInfo } from "@skywar/common";
import { ownerOf } from "./game.ts";
import { availableConstructions, islandModifiers, productionDuration } from "./rules/index.ts";
import type { Game, Island, Player } from "./state.ts";

function playerInfo(player: Player): PlayerInfo {
    return { id: player.id, name: player.name, status: player.status };
}

function ownerInfo(game: Game, island: Island): PlayerInfo | null {
    const owner = ownerOf(game, island);
    return owner ? playerInfo(owner) : null;
}

function fleetView(island: Island): Fleet | null {
    if (!island.fleet) return null;
    return { owner_id: island.fleet.ownerId, units: island.fleet.units.map((u) => ({ ...u })) };
}

/**
 * The yard with a counter per item: start -1 while queued, otherwise the
 * expected start and end ticks at the current duration.
 */
function yardView(game: Game, island: Island): DataConstruct[] {
    return island.yard.map((p) => {
        let counter = { start: -1, end: -1 };
        if (p.started) {
            const duration = productionDuration(game, island, p);
            const end = game.currentTime + Math.ceil((1 - p.progress) * duration);
            counter = { start: end - duration, end };
        }
        const construct: DataConstruct = { type: p.type, counter };
        if (p.kind === "building") {
            construct.x = p.x;
            construct.y = p.y;
        }
        return construct;
    });
}

/**
 * Full island state. Only meant for the island owner.
 */
export function fullIslandView(game: Game, island: Island): IslandInfo {
    const owner = ownerOf(game, island);
    const { food, attack, defense } = islandModifiers(island);
    return {
        type: "islands",
        id: island.id.toString(),
        attributes: {
            name: island.name,
            x: island.x,
            y: island.y,
            population: island.population,
            food,
            attack,
            defense,
            grid: island.grid,
            availableConstructions: owner ? availableConstructions(owner, island) : [],
            placedBuildings: island.placedBuildings.map((b) => ({ ...b })),
            fleet: fleetView(island),
            owner: owner ? playerInfo(owner) : null,
            events: island.news.map((n) => ({ ...n })),
            yard: yardView(game, island),
        },
    };
}

/**
 * Island state visible to anyone: position, shape and owner.
 * TODO(phase-6): reveal buildings and fleets according to fog of war
 */
export function publicIslandView(game: Game, island: Island): IslandInfo {
    return {
        type: "islands",
        id: island.id.toString(),
        attributes: {
            name: island.name,
            x: island.x,
            y: island.y,
            population: 0,
            food: 0,
            attack: 0,
            defense: 0,
            grid: island.grid,
            availableConstructions: [],
            placedBuildings: [],
            fleet: null,
            owner: ownerInfo(game, island),
            events: [],
            yard: [],
        },
    };
}

/**
 * The island as seen by a player: full view for the owner, public view for everyone else.
 */
export function islandView(game: Game, island: Island, viewer: Player): IslandInfo {
    return island.ownerId === viewer.id ? fullIslandView(game, island) : publicIslandView(game, island);
}

export function gameView(game: Game, viewer: Player): GameInfo {
    return {
        type: "games",
        id: game.id.toString(),
        attributes: {
            status: game.status,
            players: game.players.map(playerInfo),
            islands: game.islands.map((island) => islandView(game, island, viewer)),
            playerResources: {
                material: viewer.material,
                ether: viewer.ether,
            },
            mapWidth: game.mapWidth,
            mapHeight: game.mapHeight,
            tickDuration: game.config.TICK_DURATION,
            currentTime: game.currentTime,
            startTime: game.startTime,
        },
    };
}
