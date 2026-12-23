import { BuildingType } from "@skywar/common";
import { describe, expect, it } from "vitest";
import { NEVER, islandModifiers, populationGrowTime, produceResources } from "../src/rules/index.ts";
import { placeFinished, setupGame } from "./helpers.ts";

describe("population growth", () => {
    it("never grows without spare food", () => {
        const { game } = setupGame();
        expect(populationGrowTime(game.config, 1, 1)).toBe(NEVER);
    });

    it("grows after the grow time, counted in ticks", () => {
        const { game, player, island } = setupGame();
        game.config.TIME_FACTOR = 1;
        placeFinished(island, BuildingType.TOWNHALL, 12, 12); // 5 food
        island.population = 1;
        expect(islandModifiers(island).food).toBe(5);
        const growTime = populationGrowTime(game.config, 5, 1); // 240 / 4 = 60 ticks

        expect(growTime).toBe(60);
        for (let i = 0; i < growTime; i++) {
            produceResources(game, player, island);
            game.currentTime++;
        }
        expect(island.population).toBe(1);
        produceResources(game, player, island);
        expect(island.population).toBe(2);
    });
});
