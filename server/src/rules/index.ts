import { PlayerStatus } from "@skywar/common";
import { ownerOf } from "../game.ts";
import type { Game } from "../state.ts";
import { updateSieges, updateUnitStatuses } from "./combat/index.ts";
import { isCycleTick, produceIncome, updatePopulation } from "./economy.ts";
import { runCycleEffects } from "./effects.ts";
import { updatePlayerStatuses } from "./lifecycle.ts";
import { updateProductionQueue } from "./production.ts";
import { updateResearch } from "./research.ts";
import { updateTravels } from "./travel.ts";
import { updateMemories } from "./vision.ts";

export * from "./buildings.ts";
export * from "./chat.ts";
export * from "./combat/index.ts";
export * from "./economy.ts";
export * from "./effects.ts";
export * from "./errors.ts";
export * from "./fleet.ts";
export * from "./lifecycle.ts";
export * from "./placement.ts";
export * from "./production.ts";
export * from "./research.ts";
export * from "./travel.ts";
export * from "./units.ts";
export * from "./vision.ts";

/**
 * Advance a game by one tick. Fleets arrive (and fight) first; once per cycle the
 * besieging fleets attack again and unit statuses act. Then each system runs in turn on
 * every island whose owner is still alive: income and building effects come once per
 * cycle. Then every living player researches, and players left with nothing die. Last,
 * every player remembers the islands they see.
 */
export function tick(game: Game) {
    if (game.currentTime === 0) {
        game.startTime = Date.now();
    }
    updateTravels(game);
    const cycle = isCycleTick(game);
    if (cycle) {
        updateSieges(game);
        updateUnitStatuses(game);
    }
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
    for (const player of game.players) {
        if (player.status === PlayerStatus.ALIVE) updateResearch(game, player);
    }
    updatePlayerStatuses(game);
    updateMemories(game);
    game.currentTime++;
}
