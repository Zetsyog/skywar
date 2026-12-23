/**
 * Players leaving the game. The server code is not in the archive: the rules are inferred
 * (docs/ROADMAP.md, Phase 3).
 */
import { PlayerStatus } from "@skywar/common";
import { ownedIslands } from "../game.ts";
import { fleetOf } from "../island.ts";
import { getLogger } from "../logger.ts";
import type { Game, Player } from "../state.ts";

const logger = getLogger("lifecycle");

/**
 * @returns whether the player still has something in the game: an island, or a unit
 * stationed or in flight
 */
export function hasPresence(game: Game, player: Player): boolean {
    return (
        ownedIslands(game, player.id).length > 0 ||
        game.islands.some((island) => fleetOf(island, player.id) !== undefined) ||
        game.travels.some((travel) => travel.ownerId === player.id)
    );
}

/**
 * A living player with no island and no unit is dead (inferred)
 */
export function updatePlayerStatuses(game: Game) {
    for (const player of game.players) {
        if (player.status !== PlayerStatus.ALIVE || hasPresence(game, player)) continue;
        player.status = PlayerStatus.DEAD;
        logger.debug("player %d is dead", player.id);
    }
}
