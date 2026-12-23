import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameStatus, ShipType } from "@skywar/common";
import { setStatus } from "../src/game.ts";
import { GameManager } from "../src/gameManager.ts";
import type { Game } from "../src/state.ts";
import { createTestConfig } from "./helpers.ts";

const TICK_MS = 1000;

function manager(poolSize = 2) {
    return new GameManager({ ...createTestConfig(), TICK_DURATION: TICK_MS / 1000 }, poolSize);
}

function playing(m: GameManager, seed: string): Game {
    const game = m.startGame(seed);
    setStatus(game, GameStatus.PLAY);
    return game;
}

describe("game manager", () => {
    it("refuses to start more games than its pool size", () => {
        const m = manager(1);
        m.startGame("one");
        expect(() => m.startGame("two")).toThrow("Game pool is full");
    });

    it("gives games increasing ids and finds them by id", () => {
        const m = manager();
        const a = m.startGame("a");
        const b = m.startGame("b");
        expect([a.id, b.id]).toEqual([0, 1]);
        expect(m.getGame(1)).toBe(b);
        expect(m.getGame(2)).toBeUndefined();
    });

    it("seeds a dev game with players, a home island, a fleet and a colonist", () => {
        const game = manager().startGame("dev", { devSeed: true });
        expect(game.players).toHaveLength(5);
        expect(game.islands[0]!.ownerId).toBe(0);
        const units = game.islands[0]!.fleets[0]!.units;
        expect(units.map((u) => u.type)).toEqual([...Array<ShipType>(10).fill(ShipType.APICOPTER), ShipType.BALLOON]);
    });

    it("only advances games that are being played", () => {
        const m = manager();
        const waiting = m.startGame("waiting");
        const running = playing(m, "running");
        m.update();
        expect(waiting.currentTime).toBe(0);
        expect(running.currentTime).toBe(1);
    });

    it("keeps advancing the other games when one fails", () => {
        const m = manager();
        const broken = playing(m, "broken");
        const healthy = playing(m, "healthy");
        broken.islands = null as unknown as Game["islands"];
        expect(() => {
            m.update();
        }).not.toThrow();
        expect(healthy.currentTime).toBe(1);
    });
});

describe("tick loop", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("ticks once at start, then once per TICK_DURATION", () => {
        const m = manager();
        const game = playing(m, "loop");
        m.start();
        expect(game.currentTime).toBe(1);
        vi.advanceTimersByTime(TICK_MS * 3);
        expect(game.currentTime).toBe(4);
        m.stop();
    });

    it("catches up on the ticks it missed while the process was busy", () => {
        const m = manager();
        const game = playing(m, "late");
        m.start();
        // The clock jumps 5 ticks ahead without any timer firing, as if the event loop were blocked
        vi.setSystemTime(Date.now() + TICK_MS * 5);
        vi.advanceTimersToNextTimer(); // fires one tick later, at 6 ticks after the start
        // one tick per elapsed TICK_DURATION, plus the one at start
        expect(game.currentTime).toBe(7);
        m.stop();
    });

    it("stops ticking when stopped", () => {
        const m = manager();
        const game = playing(m, "stop");
        m.start();
        m.stop();
        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(TICK_MS * 10);
        expect(game.currentTime).toBe(1);
    });
});
