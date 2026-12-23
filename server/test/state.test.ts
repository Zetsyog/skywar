import { describe, expect, it } from "vitest";
import { BuildingType, GameStatus, ShipType, Tile } from "@skywar/common";
import { setStatus, withRng } from "../src/game.ts";
import { GameManager } from "../src/gameManager.ts";
import { enqueueBuildingOrder, enqueueShipOrder, startTravel, tick } from "../src/rules/index.ts";
import type { Game } from "../src/state.ts";
import { createTestConfig } from "./helpers.ts";

function devGame(): Game {
    const manager = new GameManager({ ...createTestConfig(), START_MATERIAL: 9999, START_ETHER: 9999 }, 1);
    const game = manager.startGame("state-test", { devSeed: true });
    setStatus(game, GameStatus.PLAY);
    const home = game.islands[0]!;
    home.grid = home.grid.map((col) => col.map(() => Tile.DIRT));
    return game;
}

const roundTrip = (game: Game): Game => JSON.parse(JSON.stringify(game)) as Game;

/** Everything but the wall clock timestamp */
const comparable = (game: Game) => ({ ...game, startTime: 0 });

describe("game state", () => {
    it("survives a JSON round trip mid-game and keeps evolving the same way", () => {
        const game = devGame();
        enqueueBuildingOrder(game, 0, 0, BuildingType.TOWNHALL, 12, 12);
        enqueueBuildingOrder(game, 0, 0, BuildingType.WORKSHOP, 15, 15);
        for (let i = 0; i < 4; i++) tick(game);

        const copy = roundTrip(game);
        expect(comparable(copy)).toEqual(comparable(game));

        for (const g of [game, copy]) {
            for (let i = 0; i < 10; i++) tick(g);
            enqueueShipOrder(g, 0, 0, ShipType.APICOPTER);
            for (let i = 0; i < 10; i++) tick(g);
        }
        expect(comparable(copy)).toEqual(comparable(game));
        expect(game.islands[0]!.yard.length + game.islands[0]!.placedBuildings.length).toBeGreaterThan(0);
    });

    it("survives a JSON round trip halfway through a travel", () => {
        const game = devGame();
        game.config.TIME_FACTOR = 1;
        const [home, dest] = game.islands;
        dest!.x = home!.x + 200;
        dest!.y = home!.y;
        const units = home!.fleets[0]!.units.slice(0, 3).map((u) => u.id);
        startTravel(game, 0, home!.id, units, dest!.id, { oneShot: true, autoColonize: false, priorities: [] });
        for (let i = 0; i < 10; i++) tick(game);

        const copy = roundTrip(game);
        expect(comparable(copy)).toEqual(comparable(game));
        for (const g of [game, copy]) for (let i = 0; i < 30; i++) tick(g);
        expect(comparable(copy)).toEqual(comparable(game));
        expect(game.travels).toEqual([]);
        expect(dest!.fleets[0]!.units.map((u) => u.id)).toEqual(units);
    });

    it("carries the random sequence across a save and restore", () => {
        const game = devGame();
        withRng(game, (rng) => rng.quick());
        const copy = roundTrip(game);
        expect(withRng(copy, (rng) => [rng.quick(), rng.quick()])).toEqual(
            withRng(game, (rng) => [rng.quick(), rng.quick()]),
        );
    });
});
