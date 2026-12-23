import { PlayerStatus } from "@skywar/common";
import { ownerOf } from "../game.ts";
import type { Game } from "../state.ts";
import { isCycleTick, produceIncome, updatePopulation } from "./economy.ts";
import { runCycleEffects } from "./effects.ts";
import { updateProductionQueue } from "./production.ts";
import { updateTravels } from "./travel.ts";

export * from "./buildings.ts";
export * from "./economy.ts";
export * from "./effects.ts";
export * from "./errors.ts";
export * from "./fleet.ts";
export * from "./placement.ts";
export * from "./production.ts";
export * from "./travel.ts";
export * from "./units.ts";

/**
 * Advance a game by one tick. Fleets arrive first, then each system runs in
 * turn on every island whose owner is still alive. Income and building
 * effects come once per cycle.
 */
export function tick(game: Game) {
    if (game.currentTime === 0) {
        game.startTime = Date.now();
    }
    updateTravels(game);
    const cycle = isCycleTick(game);
    for (const island of game.islands) {
        const owner = ownerOf(game, island);
        if (owner?.status !== PlayerStatus.ALIVE) continue;
        updateProductionQueue(game, island);
        if (cycle) {
            produceIncome(game, owner, island);
            runCycleEffects(game, owner, island);
        }
        updatePopulation(game, island);
    }
    game.currentTime++;
}
