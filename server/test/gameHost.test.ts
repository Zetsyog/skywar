import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameStatus, Race, ShipType } from "@skywar/common";
import { type Game, GameRuleError, gameView, islandView, setStatus } from "@skywar/engine";
import { type GameUpdate, InProcessGameHost } from "../src/gameHost.ts";
import { createTestConfig, startGame } from "./helpers.ts";

const TICK_MS = 1000;

function newHost(poolSize = 2, newGameId?: () => number) {
    return new InProcessGameHost(
        { ...createTestConfig(), TICK_DURATION: TICK_MS / 1000 },
        newGameId ? { poolSize, newGameId } : { poolSize },
    );
}

function playing(host: InProcessGameHost, seed: string): Game {
    const game = startGame(host, seed);
    setStatus(game, GameStatus.PLAY);
    return game;
}

describe("game host", () => {
    it("refuses to host more games than its pool size", () => {
        const host = newHost(1);
        host.create("one");
        expect(() => host.create("two")).toThrow("Game pool is full");
    });

    it("gives games increasing ids by default, and knows them by id", () => {
        const host = newHost();
        expect([host.create("a"), host.create("b")]).toEqual([0, 1]);
        expect(host.has(1)).toBe(true);
        expect(host.has(2)).toBe(false);
    });

    it("takes the ids of new games from the allocator it is given", () => {
        const ids = [40, 41];
        const host = newHost(2, () => ids.shift()!);
        expect([host.create("a"), host.create("b")]).toEqual([40, 41]);
        expect(host.getGame(41)!.id).toBe(41);
    });

    it("seeds a dev game with players, a home island, a fleet and a colonist", () => {
        const host = newHost();
        const id = host.create("dev", { devSeed: true });
        const game = host.getGame(id)!;
        expect(host.isDevGame(id)).toBe(true);
        expect(game.players).toHaveLength(5);
        expect(host.hasPlayer(id, 4)).toBe(true);
        expect(host.hasPlayer(id, 5)).toBe(false);
        expect(game.islands[0]!.ownerId).toBe(0);
        const units = game.islands[0]!.fleets[0]!.units;
        expect(units.map((u) => u.type)).toEqual([...Array<ShipType>(10).fill(ShipType.APICOPTER), ShipType.BALLOON]);
    });

    it("only advances games that are being played", () => {
        const host = newHost();
        const waiting = startGame(host, "waiting");
        const running = playing(host, "running");
        host.update();
        expect(waiting.currentTime).toBe(0);
        expect(running.currentTime).toBe(1);
    });

    it("keeps advancing the other games when one fails", () => {
        const host = newHost();
        const broken = playing(host, "broken");
        const healthy = playing(host, "healthy");
        broken.islands = null as unknown as Game["islands"];
        expect(() => {
            host.update();
        }).not.toThrow();
        expect(healthy.currentTime).toBe(1);
    });
});

describe("orders and views", () => {
    it("applies a join, and gives back the new player's id", () => {
        const host = newHost();
        const id = host.create("lobby");
        expect(host.applyOrder(id, null, { kind: "join", name: "Ada", race: Race.RACE0 })).toEqual({ playerId: 0 });
        expect(host.hasPlayer(id, 0)).toBe(true);
    });

    it("lets a refusal of the rules through", () => {
        const host = newHost();
        const id = host.create("lobby");
        expect(() => host.applyOrder(id, null, { kind: "giveUp" })).toThrow(GameRuleError);
    });

    it("shows each player what they may see", () => {
        const host = newHost();
        const id = host.create("dev", { devSeed: true });
        const game = host.getGame(id)!;
        const [ada, bob] = game.players;
        expect(host.view(id, 0, { kind: "game" })).toEqual(gameView(game, ada));
        expect(host.view(id, null, { kind: "game" })).toEqual(gameView(game, undefined));
        expect(host.view(id, 1, { kind: "island", islandId: 0 })).toEqual(islandView(game, game.islands[0]!, bob));
        expect(host.view(id, 0, { kind: "island", islandId: 999 })).toBeUndefined();
        expect(host.view(id, 0, { kind: "fight", fightId: 0 })).toBeUndefined();
        host.applyOrder(id, 0, { kind: "writeChat", text: "hi", channel: 1, time: 5 });
        expect(host.view(id, 0, { kind: "chat", since: -1 }).map((m) => m.text)).toEqual(["hi"]);
    });

    it("refuses an unknown game: the caller checks first", () => {
        expect(() => newHost().view(7, null, { kind: "game" })).toThrow(/no game 7/);
    });
});

describe("subscriptions", () => {
    it("tell the listener the current state, then every tick and accepted order", () => {
        const host = newHost();
        const id = host.create("followed", { devSeed: true });
        const updates: GameUpdate[] = [];
        host.subscribe(id, (u) => updates.push(u));
        host.update();
        host.applyOrder(id, 0, { kind: "writeChat", text: "hi", channel: 1, time: 5 });
        expect(updates).toEqual([
            { tick: 0, status: GameStatus.PLAY },
            { tick: 1, status: GameStatus.PLAY },
            { tick: 1, status: GameStatus.PLAY },
        ]);
    });

    it("say nothing of a refused order, nor after the listener stops", () => {
        const host = newHost();
        const id = host.create("lobby");
        const updates: GameUpdate[] = [];
        const stop = host.subscribe(id, (u) => updates.push(u));
        expect(() => host.applyOrder(id, null, { kind: "giveUp" })).toThrow(GameRuleError);
        host.applyOrder(id, null, { kind: "join", name: "Ada", race: Race.RACE0 });
        stop();
        host.applyOrder(id, null, { kind: "join", name: "Bob", race: Race.RACE0 });
        expect(updates).toHaveLength(2);
    });
});

describe("snapshots", () => {
    it("are copies that a host restores as they were, with their dev flag", () => {
        const host = newHost();
        const id = host.create("dev", { devSeed: true });
        const snapshot = host.snapshot(id);
        host.getGame(id)!.currentTime = 50;
        expect(snapshot.state.currentTime).toBe(0);

        const other = newHost();
        other.restore(snapshot);
        expect(other.isDevGame(id)).toBe(true);
        expect(other.getGame(id)).toEqual(snapshot.state);
        expect(other.getGame(id)).not.toBe(snapshot.state);
    });

    it("replace the hosted game of the same id, and tell its listeners", () => {
        const host = newHost(1);
        const game = playing(host, "replaced");
        const snapshot = host.snapshot(game.id);
        host.update();
        const updates: GameUpdate[] = [];
        host.subscribe(game.id, (u) => updates.push(u));
        host.restore({ ...snapshot, devGame: false });
        expect(host.getGame(game.id)!.currentTime).toBe(0);
        expect(updates.map((u) => u.tick)).toEqual([1, 0]);
    });

    it("count against the pool size", () => {
        const host = newHost(1);
        host.create("full");
        const source = newHost();
        const snapshot = source.snapshot(source.create("x"));
        expect(() => {
            host.restore({ ...snapshot, state: { ...snapshot.state, id: 9 } });
        }).toThrow("Game pool is full");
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
        const host = newHost();
        const game = playing(host, "loop");
        host.start();
        expect(game.currentTime).toBe(1);
        vi.advanceTimersByTime(TICK_MS * 3);
        expect(game.currentTime).toBe(4);
        host.stop();
    });

    it("catches up on the ticks it missed while the process was busy", () => {
        const host = newHost();
        const game = playing(host, "late");
        host.start();
        // The clock jumps 5 ticks ahead without any timer firing, as if the event loop were blocked
        vi.setSystemTime(Date.now() + TICK_MS * 5);
        vi.advanceTimersToNextTimer(); // fires one tick later, at 6 ticks after the start
        // one tick per elapsed TICK_DURATION, plus the one at start
        expect(game.currentTime).toBe(7);
        host.stop();
    });

    it("stops ticking when stopped", () => {
        const host = newHost();
        const game = playing(host, "stop");
        host.start();
        host.stop();
        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(TICK_MS * 10);
        expect(game.currentTime).toBe(1);
    });
});
