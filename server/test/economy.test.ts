import { describe, expect, it } from "vitest";
import { BuildingType, IslandNewsKind, getBuildingDef } from "@skywar/common";
import {
    NEVER,
    cycleTicks,
    isCycleTick,
    islandIncome,
    islandModifiers,
    islandViewRange,
    populationBuildBonus,
    populationGrowTime,
    populationStarveTime,
    produceIncome,
    tick,
    updatePopulation,
} from "../src/rules/index.ts";
import { placeFinished, setupGame } from "./helpers.ts";

const townhall = getBuildingDef(BuildingType.TOWNHALL)!;
const quarry = getBuildingDef(BuildingType.QUARRY)!;

describe("island income", () => {
    it("adds the income of every finished building", () => {
        const { player, island } = setupGame();
        placeFinished(island, BuildingType.TOWNHALL, 12, 12);
        placeFinished(island, BuildingType.QUARRY, 20, 20);
        expect(islandIncome(player, island)).toEqual({
            material: townhall.tickResources.material + quarry.tickResources.material,
            ether: 0,
        });
    });

    it("ignores buildings under construction", () => {
        const { player, island } = setupGame();
        placeFinished(island, BuildingType.TOWNHALL, 12, 12);
        island.placedBuildings[0]!.progress = 0.99;
        expect(islandIncome(player, island)).toEqual({ material: 0, ether: 0 });
        expect(islandModifiers(island).food).toBe(0);
    });

    it("pays the income to the island owner", () => {
        const { game, player, island } = setupGame(100, 10);
        placeFinished(island, BuildingType.TOWNHALL, 12, 12);
        produceIncome(game, player, island);
        expect(player.material).toBe(100 + townhall.tickResources.material);
        expect(player.ether).toBe(10);
    });

    it("caps resources at MAX_RESOURCE", () => {
        const { game, player, island } = setupGame(9998, 0);
        placeFinished(island, BuildingType.TOWNHALL, 12, 12);
        produceIncome(game, player, island);
        expect(player.material).toBe(game.config.MAX_RESOURCE);
    });
});

describe("cycles", () => {
    it("last 10 time units", () => {
        const { game } = setupGame();
        game.config.TIME_FACTOR = 1;
        expect(cycleTicks(game.config)).toBe(10);
        game.config.TIME_FACTOR = 0.5;
        expect(cycleTicks(game.config)).toBe(5);
    });

    it("never last less than one tick", () => {
        const { game } = setupGame();
        game.config.TIME_FACTOR = 0.01;
        expect(cycleTicks(game.config)).toBe(1);
        game.currentTime = 7;
        expect(isCycleTick(game)).toBe(true);
    });

    it("pay the income once per cycle, not every tick", () => {
        const { game, player, island } = setupGame(100, 0);
        game.config.TIME_FACTOR = 1;
        placeFinished(island, BuildingType.TOWNHALL, 12, 12);
        for (let i = 0; i < 25; i++) tick(game); // cycles start at ticks 0, 10 and 20
        expect(player.material).toBe(100 + 3 * townhall.tickResources.material);
    });
});

describe("island modifiers", () => {
    it("adds up the food of finished buildings", () => {
        const { island } = setupGame();
        placeFinished(island, BuildingType.TOWNHALL, 12, 12);
        placeFinished(island, BuildingType.FIELD, 20, 20);
        placeFinished(island, BuildingType.FIELD, 22, 22);
        expect(islandModifiers(island).food).toBe(5 + 2 + 2);
    });

    it("takes the largest view instead of adding them up", () => {
        const { island } = setupGame();
        placeFinished(island, BuildingType.WATCH_TOWER, 12, 12);
        placeFinished(island, BuildingType.WATCH_TOWER, 20, 20);
        expect(islandModifiers(island).view).toBe(300);
    });

    it("sees 100 far without a view building, and 300 with a finished Watch tower", () => {
        const { island } = setupGame();
        expect(islandViewRange(island)).toBe(100);
        placeFinished(island, BuildingType.WATCH_TOWER, 12, 12);
        island.placedBuildings[0]!.progress = 0.5;
        expect(islandViewRange(island)).toBe(100);
        island.placedBuildings[0]!.progress = 1;
        expect(islandViewRange(island)).toBe(300);
    });
});

describe("population timings", () => {
    it("never grows when people reach the food", () => {
        const { game } = setupGame();
        expect(populationGrowTime(game.config, 5, 5)).toBe(NEVER);
        expect(populationGrowTime(game.config, 5, 6)).toBe(NEVER);
    });

    it("grows faster with more spare food, up to 20 spare", () => {
        const { game } = setupGame();
        game.config.TIME_FACTOR = 1;
        expect(populationGrowTime(game.config, 2, 1)).toBe(240);
        expect(populationGrowTime(game.config, 5, 1)).toBe(60);
        expect(populationGrowTime(game.config, 21, 1)).toBe(12);
        expect(populationGrowTime(game.config, 50, 1)).toBe(12);
    });

    it("never takes less than one tick to grow", () => {
        const { game } = setupGame();
        game.config.TIME_FACTOR = 0.0001;
        expect(populationGrowTime(game.config, 21, 1)).toBe(1);
    });

    it("only starves above food + FOOD_STARVATION_LIMIT", () => {
        const { game } = setupGame();
        game.config.TIME_FACTOR = 1;
        const limit = 5 + game.config.FOOD_STARVATION_LIMIT;
        expect(populationStarveTime(game.config, 5, limit)).toBe(NEVER);
        expect(populationStarveTime(game.config, 5, limit + 1)).toBe(240);
        expect(populationStarveTime(game.config, 5, limit + 4)).toBe(60);
    });

    it("does not grow without food and restarts the growth timer every tick", () => {
        const { game, island } = setupGame();
        island.population = 0; // no townhall: 0 food
        for (let i = 0; i < 100; i++) {
            updatePopulation(game, island);
            game.currentTime++;
        }
        expect(island.population).toBe(0);
        expect(island.lastPopulationGainTick).toBe(99);
    });
});

describe("starvation", () => {
    it("removes one person after the starve time and adds a news item", () => {
        const { game, island } = setupGame();
        game.config.TIME_FACTOR = 1;
        placeFinished(island, BuildingType.TOWNHALL, 12, 12); // 5 food
        island.population = 5 + game.config.FOOD_STARVATION_LIMIT + 4;
        island.lastPopulationGainTick = 0;
        const starveTime = populationStarveTime(game.config, 5, island.population);
        expect(starveTime).toBe(60);

        for (let i = 0; i < starveTime; i++) {
            updatePopulation(game, island);
            game.currentTime++;
        }
        expect(island.population).toBe(11);
        expect(island.news).toEqual([]);

        updatePopulation(game, island);
        expect(island.population).toBe(10);
        expect(island.news).toEqual([{ tick: starveTime, kind: IslandNewsKind.STARVATION }]);
        expect(island.lastPopulationGainTick).toBe(starveTime);
    });

    it("stops at food + FOOD_STARVATION_LIMIT", () => {
        const { game, island } = setupGame();
        placeFinished(island, BuildingType.TOWNHALL, 12, 12); // 5 food
        island.population = 12;
        for (let i = 0; i < 10_000; i++) {
            updatePopulation(game, island);
            game.currentTime++;
        }
        expect(island.population).toBe(5 + game.config.FOOD_STARVATION_LIMIT);
        expect(island.news).toHaveLength(5);
    });
});

describe("population build bonus", () => {
    // archive/web/src/Yard.hx getPopulationBuildBonus: sqrt(4 / max(0.5, pop / 2))
    it("stops production without population", () => {
        expect(populationBuildBonus(0)).toBe(NEVER);
    });

    it("is twice as long with 2 people and half as long with 32", () => {
        expect(populationBuildBonus(2)).toBe(2);
        expect(populationBuildBonus(8)).toBe(1);
        expect(populationBuildBonus(32)).toBe(0.5);
    });

    it("takes 2√2 times as long with one person", () => {
        expect(populationBuildBonus(1)).toBeCloseTo(Math.SQRT2 * 2);
    });
});
