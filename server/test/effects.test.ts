import { describe, expect, it } from "vitest";
import { BuildingType, ShipType, Technology, getBuildingDef, getShipDef } from "@skywar/common";
import {
    FIRE_STATION_REPAIR,
    RESTORE_REPAIR,
    WINDMILL_FIELD_FOOD,
    addShipToIsland,
    cycleTicks,
    islandIncome,
    islandModifiers,
    runCycleEffects,
    tick,
} from "../src/rules/index.ts";
import { placeFinished, setupGame } from "./helpers.ts";

const quarry = getBuildingDef(BuildingType.QUARRY)!;
const pump = getBuildingDef(BuildingType.PUMP)!;

describe("extra income", () => {
    it("gives a Quarry 1 more material with GEOLOGY", () => {
        const { player, island } = setupGame();
        placeFinished(island, BuildingType.QUARRY, 20, 20);
        expect(islandIncome(player, island).material).toBe(quarry.tickResources.material);
        player.technologies.push(Technology.GEOLOGY);
        expect(islandIncome(player, island).material).toBe(quarry.tickResources.material + 1);
    });

    it("gives each Pump 1 more ether with ETHERODUC", () => {
        const { player, island } = setupGame();
        placeFinished(island, BuildingType.PUMP, 7, 7);
        placeFinished(island, BuildingType.PUMP, 9, 9);
        player.technologies.push(Technology.ETHERODUC);
        expect(islandIncome(player, island).ether).toBe(2 * (pump.tickResources.ether + 1));
    });

    it("ignores buildings under construction", () => {
        const { player, island } = setupGame();
        player.technologies.push(Technology.GEOLOGY);
        placeFinished(island, BuildingType.QUARRY, 20, 20);
        island.placedBuildings[0]!.progress = 0.5;
        expect(islandIncome(player, island)).toEqual({ material: 0, ether: 0 });
    });
});

describe("per-cycle effects", () => {
    it("repairs the first damaged unit with a Workshop and RESTORE", () => {
        const { game, player, island } = setupGame();
        island.fleets = [];
        addShipToIsland(game, island, ShipType.APICOPTER);
        addShipToIsland(game, island, ShipType.APICOPTER);
        const [first, second] = island.fleets[0]!.units;
        const maxLife = getShipDef(ShipType.APICOPTER)!.life;
        first!.life = maxLife - 2;
        second!.life = 1;
        placeFinished(island, BuildingType.WORKSHOP, 12, 12);

        runCycleEffects(game, player, island);
        expect(first!.life).toBe(maxLife - 2); // no RESTORE yet

        player.technologies.push(Technology.RESTORE);
        runCycleEffects(game, player, island);
        expect(first!.life).toBe(maxLife); // capped at its maximum
        expect(second!.life).toBe(1);
        runCycleEffects(game, player, island);
        expect(second!.life).toBe(1 + RESTORE_REPAIR);
    });

    it("repairs every finished building with a Fire station", () => {
        const { game, player, island } = setupGame();
        placeFinished(island, BuildingType.FIRE_STATION, 12, 12);
        placeFinished(island, BuildingType.WEAVER, 14, 14);
        placeFinished(island, BuildingType.FARM, 16, 16);
        const weaver = island.placedBuildings[1]!;
        const farm = island.placedBuildings[2]!;
        const life = getBuildingDef(BuildingType.WEAVER)!.life;
        weaver.life = life - 3;
        farm.life = getBuildingDef(BuildingType.FARM)!.life;

        runCycleEffects(game, player, island);
        expect(weaver.life).toBe(life - 3 + FIRE_STATION_REPAIR);
        expect(farm.life).toBe(getBuildingDef(BuildingType.FARM)!.life);
    });

    it("runs once per cycle from the tick", () => {
        const { game, island } = setupGame();
        placeFinished(island, BuildingType.FIRE_STATION, 12, 12);
        placeFinished(island, BuildingType.WEAVER, 14, 14);
        const weaver = island.placedBuildings[1]!;
        weaver.life = 10;
        for (let i = 0; i < cycleTicks(game.config) * 3; i++) tick(game);
        expect(weaver.life).toBe(10 + 3 * FIRE_STATION_REPAIR);
    });
});

describe("Windmill", () => {
    it("adds food for each finished Field on its island", () => {
        const { island } = setupGame();
        placeFinished(island, BuildingType.FIELD, 12, 12);
        placeFinished(island, BuildingType.FIELD, 14, 14);
        const fieldFood = getBuildingDef(BuildingType.FIELD)!.islandModifier.food;
        expect(islandModifiers(island).food).toBe(2 * fieldFood);

        placeFinished(island, BuildingType.WINDMILL, 20, 20);
        expect(islandModifiers(island).food).toBe(2 * fieldFood + 2 * WINDMILL_FIELD_FOOD);

        island.placedBuildings[0]!.progress = 0.5; // a field under construction counts for nothing
        expect(islandModifiers(island).food).toBe(fieldFood + WINDMILL_FIELD_FOOD);
    });
});
