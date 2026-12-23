import { describe, expect, it } from "vitest";
import { NEVER } from "../src/GameLogic.ts";
import { createGame } from "./helpers.ts";

describe("population growth", () => {
    it("never grows without spare food", () => {
        const { logic } = createGame();
        expect(logic.getPopulationGrowTime(1, 1)).toBe(NEVER);
    });

    it("grows after the grow time, counted in ticks", () => {
        const { logic, game, island } = createGame();
        logic.config.TIME_FACTOR = 1;
        island.food = 5;
        island.population = 1;
        island.dirty = false; // keep food as set (no buildings to recompute it from)
        const growTime = logic.getPopulationGrowTime(5, 1); // 240 / 4 = 60 ticks

        expect(growTime).toBe(60);
        for (let i = 0; i < growTime; i++) {
            logic.produceResources(game, island.owner!, island);
            game.currentTime++;
        }
        expect(island.population).toBe(1);
        logic.produceResources(game, island.owner!, island);
        expect(island.population).toBe(2);
    });
});
