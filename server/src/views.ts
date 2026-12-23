/**
 * What each player is allowed to see. Turns the game state into the
 * documents sent to clients (types from @skywar/common). Fog of war belongs here.
 */
import type { DataConstruct, Fleet, GameInfo, IslandInfo, PlayerInfo } from "@skywar/common";
import { ownedIslands, ownerOf } from "./game.ts";
import {
    constructionOrders,
    isPaused,
    islandIncome,
    islandModifiers,
    maxUnits,
    playerUnits,
    productionDuration,
} from "./rules/index.ts";
import type { Game, Island, Player } from "./state.ts";

function playerInfo(player: Player): PlayerInfo {
    return { id: player.id, name: player.name, status: player.status, power: player.power };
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
 * The yard with a counter per item, at the current duration: the expected
 * start and end ticks once started; while queued, start -1 and end - start
 * the duration.
 */
function yardView(game: Game, island: Island): DataConstruct[] {
    return island.yard.map((p) => {
        const duration = productionDuration(game, island, p);
        let counter = { start: -1, end: -1 + duration };
        if (p.started) {
            const end = game.currentTime + Math.ceil((1 - p.progress) * duration);
            counter = { start: end - duration, end };
        }
        const construct: DataConstruct = {
            type: p.type,
            counter,
            started: p.started,
            paused: isPaused(game, island, p),
            progress: p.progress,
        };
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
            availableConstructions: owner ? constructionOrders(game, owner, island) : [],
            placedBuildings: island.placedBuildings.map((b) => ({ ...b })),
            ruins: island.ruins.map((r) => ({ ...r })),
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
            ruins: [],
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
    const income = { material: 0, ether: 0 };
    for (const island of ownedIslands(game, viewer.id)) {
        const islandResources = islandIncome(viewer, island);
        income.material += islandResources.material;
        income.ether += islandResources.ether;
    }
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
                units: playerUnits(game, viewer),
                maxUnits: maxUnits(game, viewer),
                income,
            },
            mapWidth: game.mapWidth,
            mapHeight: game.mapHeight,
            tickDuration: game.config.TICK_DURATION,
            currentTime: game.currentTime,
            startTime: game.startTime,
        },
    };
}
