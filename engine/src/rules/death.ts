/**
 * The death of a player, and the phantom islands they leave. A destroyed townhall kills its owner
 * (`Frag(killer, dead)` in archive/web/src/fight/Resolver.hx). What became of the rest of their empire is not in the
 * archive: phantom islands and ships that disappear are choices of this remake (docs/ROADMAP.md, Game lifecycle).
 */
import { PlayerStatus } from "@skywar/common";
import { ownedIslands, ownerOf } from "../game.ts";
import { getLogger } from "../log.ts";
import type { Game, Island, Player } from "../state.ts";
import { isTownhall } from "./combat/raze.ts";

const logger = getLogger("death");

/**
 * The player is out of the game: every unit of theirs disappears, stationed or in flight, and their islands stay as
 * they are. A player who gave up before keeps that status.
 */
export function killPlayer(game: Game, player: Player) {
    if (player.status === PlayerStatus.ALIVE) player.status = PlayerStatus.DEAD;
    for (const island of game.islands) island.fleets = island.fleets.filter((f) => f.ownerId !== player.id);
    game.travels = game.travels.filter((t) => t.ownerId !== player.id);
    logger.info("game %d: player %d is dead", game.id, player.id);
}

/**
 * @returns whether the island is what is left of a player out of the game, whose townhall fell: it no longer defends
 * itself. The islands of a player who gave up do, while the townhall stands.
 */
export function isPhantom(game: Game, island: Island): boolean {
    const owner = ownerOf(game, island);
    if (!owner || owner.status === PlayerStatus.ALIVE) return false;
    return !ownedIslands(game, owner.id).some((i) => i.placedBuildings.some((b) => isTownhall(b.type)));
}
