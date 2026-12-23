import { PlayerStatus } from "@skywar/common";
import { ownerOf } from "../Game.ts";
import type { Game } from "../state.ts";
import { produceResources } from "./economy.ts";
import { updateProductionQueue } from "./production.ts";

export * from "./economy.ts";
export * from "./errors.ts";
export * from "./placement.ts";
export * from "./production.ts";

/**
 * Advance a game by one tick. Each system runs in turn on every island
 * whose owner is still alive.
 */
export function tick(game: Game) {
    if (game.currentTime === 0) {
        game.startTime = Date.now();
    }
    for (const island of game.islands) {
        const owner = ownerOf(game, island);
        if (!owner || owner.status !== PlayerStatus.ALIVE) continue;
        updateProductionQueue(game, island);
        produceResources(game, owner, island);
    }
    game.currentTime++;
}
