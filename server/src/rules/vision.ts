/**
 * What each player sees of the map, and what they remember of the islands they saw (docs/VISION.md).
 * Only islands give sight: `DataMapPlanet._view` in archive/com/Datas.hx is the only view in the archive.
 */
import { ownedIslands } from "../game.ts";
import { fleetOf } from "../island.ts";
import type { Game, Island, Player } from "../state.ts";
import { islandViewRange } from "./economy.ts";

/** What a player sees of the map: a circle per island of theirs */
export type Sight = readonly { x: number; y: number; range: number }[];

export function sightOf(game: Game, viewer: Player | undefined): Sight {
    if (!viewer) return [];
    return ownedIslands(game, viewer.id).map((i) => ({ x: i.x, y: i.y, range: islandViewRange(i) }));
}

export function inSight(sight: Sight, x: number, y: number): boolean {
    return sight.some((c) => Math.hypot(c.x - x, c.y - y) <= c.range);
}

/**
 * @returns whether the player sees what is on an island: it lies in sight of one of their islands, or they have
 * units there **(inferred)**
 */
export function seesIsland(island: Island, viewer: Player | undefined, sight: Sight): boolean {
    if (!viewer) return false;
    return fleetOf(island, viewer.id) !== undefined || inSight(sight, island.x, island.y);
}

/**
 * Keep what the player sees of the island now as their memory of it **(inferred)**: its buildings, under
 * construction included, and its ruins. Fleets move, so they are not remembered.
 */
export function rememberIsland(game: Game, player: Player, island: Island) {
    player.memory[island.id] = {
        tick: game.currentTime,
        placedBuildings: island.placedBuildings.map((b) => ({ ...b })),
        ruins: island.ruins.map((r) => ({ ...r })),
    };
}

/**
 * Refresh every player's memory of the islands they see and do not own; their own islands they always see
 */
export function updateMemories(game: Game) {
    for (const player of game.players) {
        const sight = sightOf(game, player);
        for (const island of game.islands) {
            if (island.ownerId !== player.id && seesIsland(island, player, sight)) rememberIsland(game, player, island);
        }
    }
}
