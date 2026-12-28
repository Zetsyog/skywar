import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameStatus, PlayerStatus, Race, ShipType, Tile } from "@skywar/common";
import { type Game, GameRuleError, gameView, islandView, setStatus } from "@skywar/engine";
import { type GameEnd, type GameUpdate, InProcessGameHost, type LifeEvent } from "../src/game/gameHost.ts";
import { InMemoryHistory } from "../src/game/history.ts";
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

    it("gives a new revision whenever the game may have changed, never twice", () => {
        const host = newHost();
        const id = host.create("dev", { devSeed: true });
        const seen = new Set([host.revision(id)]);
        const expectNew = () => {
            expect(seen.has(host.revision(id))).toBe(false);
            seen.add(host.revision(id));
        };
        expect(host.revision(id)).toBe([...seen][0]);
        host.update();
        expectNew();
        host.applyOrder(id, 0, { kind: "writeChat", text: "hi", channel: 1, time: 5 });
        expectNew();
        expect(() => host.applyOrder(id, 0, { kind: "join", name: "Late", race: Race.RACE0 })).toThrow(GameRuleError);
        expectNew();
        host.restore(host.snapshot(id));
        expectNew();
        const other = newHost();
        other.restore(host.snapshot(id));
        expect(seen.has(other.revision(id))).toBe(false);
    });

    it("makes a view once per revision and player", () => {
        const host = newHost();
        const id = host.create("dev", { devSeed: true });
        const view = host.view(id, 0, { kind: "game" });
        expect(host.view(id, 0, { kind: "game" })).toBe(view);
        expect(host.view(id, 1, { kind: "game" })).not.toBe(view);
        expect(host.view(id, 0, { kind: "chat", since: -1 })).toBe(host.view(id, 0, { kind: "chat", since: -1 }));
        host.update();
        const next = host.view(id, 0, { kind: "game" });
        expect(next).not.toBe(view);
        expect(next.attributes.currentTime).toBe(view.attributes.currentTime + 1);
    });

    it("moves the chat out of the game state, to the history the views read", () => {
        const history = new InMemoryHistory();
        const host = new InProcessGameHost(createTestConfig(), { poolSize: 1, history });
        const id = host.create("dev", { devSeed: true });
        host.applyOrder(id, 0, { kind: "writeChat", text: "hi", channel: 1, time: 5 });
        expect(host.getGame(id)!.outbox.chat).toEqual([]);
        expect(history.chat(id).map((m) => m.text)).toEqual(["hi"]);
        expect(host.view(id, 0, { kind: "game" }).attributes.lastChatId).toBe(0);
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

    it("keep when the game was created", () => {
        const host = newHost();
        const id = host.create("open");
        const snapshot = host.snapshot(id);
        expect(Math.abs(Date.now() - snapshot.createdAt)).toBeLessThan(10_000);
        const other = newHost();
        other.restore({ ...snapshot, createdAt: 1_000 });
        expect(other.snapshot(id).createdAt).toBe(1_000);
        expect(other.openGames()[0]?.createdAt).toBe(1_000);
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

describe("end of a game", () => {
    /** A dev game where every player but the first gave up: its next tick ends it */
    function ending(host: InProcessGameHost): Game {
        const game = startGame(host, "end", { devSeed: true });
        for (const player of game.players.slice(1)) player.status = PlayerStatus.ABANDON;
        return game;
    }

    it("is told once, with the players from first to last", () => {
        const host = newHost();
        const game = ending(host);
        const ends: GameEnd[] = [];
        host.onGameEnded((end) => ends.push(end));
        host.update();
        host.update();
        expect(game.status).toBe(GameStatus.END);
        expect(ends).toHaveLength(1);
        expect(ends[0]!.gameId).toBe(game.id);
        // The one still alive first; the others gave up
        expect(ends[0]!.players).toHaveLength(game.players.length);
        expect(ends[0]!.players[0]!.playerId).toBe(game.players[0]!.id);
        expect(ends[0]!.players[0]).toMatchObject({ status: PlayerStatus.ALIVE, race: Race.RACE0 });
        expect(ends[0]!.players[0]!.islands).toBe(game.islands.filter((i) => i.ownerId === game.players[0]!.id).length);
    });

    it("is not told again for a game restored already ended", () => {
        const host = newHost();
        const game = ending(host);
        host.update();
        const other = newHost();
        const ends: GameEnd[] = [];
        other.onGameEnded((end) => ends.push(end));
        other.restore(host.snapshot(game.id));
        expect(ends).toEqual([]);
    });

    it("goes on telling the other listeners when one fails", () => {
        const host = newHost();
        ending(host);
        const told: number[] = [];
        host.onGameEnded(() => {
            throw new Error("broken listener");
        });
        host.onGameEnded((end) => told.push(end.gameId));
        host.update();
        expect(told).toHaveLength(1);
    });
});

describe("life events", () => {
    function told(host: InProcessGameHost): LifeEvent[] {
        const events: LifeEvent[] = [];
        host.onLifeEvent((event) => events.push(event));
        return events;
    }

    it("tell a game that starts", () => {
        const host = newHost();
        const events = told(host);
        const id = host.create("start", { config: { PLAYERS_MAX: 2 } });
        const game = host.getGame(id)!;
        for (const island of game.islands) island.grid = island.grid.map((col) => col.map(() => Tile.DIRT));
        for (const [i, name] of ["Ada", "Bob"].entries()) {
            const { playerId } = host.applyOrder(id, null, { kind: "join", name, race: Race.RACE0 });
            host.applyOrder(id, playerId, { kind: "settle", islandId: i, x: 12, y: 12 });
        }
        expect(events).toEqual([{ kind: "started", gameId: id }]);
    });

    it("tell a player defeated before the end, not the start of a dev game", () => {
        const host = newHost();
        const events = told(host);
        const game = startGame(host, "life", { devSeed: true });
        const loser = game.players[1]!;
        for (const island of game.islands) {
            if (island.ownerId === loser.id) island.ownerId = null;
            island.fleets = island.fleets.filter((f) => f.ownerId !== loser.id);
        }
        game.travels = game.travels.filter((t) => t.ownerId !== loser.id);
        host.update();
        host.update();
        expect(events).toEqual([{ kind: "defeated", gameId: game.id, playerId: loser.id }]);
    });

    it("tell a player who gave up before the end, once", () => {
        const host = newHost();
        const events = told(host);
        const game = startGame(host, "life", { devSeed: true });
        host.applyOrder(game.id, 1, { kind: "giveUp" });
        host.update();
        expect(events).toEqual([{ kind: "gaveUp", gameId: game.id, playerId: 1 }]);
    });

    it("tell a game cancelled, and not as an end", () => {
        const host = newHost();
        const events = told(host);
        const ends: GameEnd[] = [];
        host.onGameEnded((end) => ends.push(end));
        const id = host.create("cancelled");
        host.applyOrder(id, null, { kind: "join", name: "Ada", race: Race.RACE0 });
        host.applyOrder(id, 0, { kind: "cancelGame" });
        expect(events).toEqual([{ kind: "cancelled", gameId: id }]);
        expect(ends).toEqual([]);
    });
});

describe("the games of the browser", () => {
    it("are made with their own config", () => {
        const host = newHost();
        const id = host.create("own", { config: { PLAYERS_MAX: 3, MAX_ISLANDS: 3 } });
        expect(host.getGame(id)!.config).toMatchObject({ PLAYERS_MAX: 3, MAX_ISLANDS: 3, TICK_DURATION: 1 });
        expect(host.getGame(id)!.islands).toHaveLength(7);
    });

    it("are listed while they wait for their players, but the dev games", () => {
        const host = newHost(3);
        startGame(host, "dev", { devSeed: true });
        const id = host.create("open", { config: { PLAYERS_MAX: 3 } });
        host.applyOrder(id, null, { kind: "join", name: "Ada", race: Race.RACE0 });
        expect(host.openGames()).toEqual([
            {
                gameId: id,
                players: [{ playerId: 0, name: "Ada", race: Race.RACE0, settled: false }],
                playersMax: 3,
                islands: host.getGame(id)!.islands.length,
                tickDuration: 1,
                createdAt: expect.any(Number) as number,
            },
        ]);
    });

    it("are removed once ended or while no one joined, not before", () => {
        const host = newHost();
        const empty = host.create("empty");
        host.remove(empty);
        expect(host.has(empty)).toBe(false);
        const id = host.create("joined");
        host.applyOrder(id, null, { kind: "join", name: "Ada", race: Race.RACE0 });
        expect(() => {
            host.remove(id);
        }).toThrow(/not ended/);
        host.applyOrder(id, 0, { kind: "cancelGame" });
        host.remove(id);
        expect(host.gameIds()).toEqual([]);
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

    it("ticks each game from its own start", () => {
        const host = newHost();
        host.start();
        const first = startGame(host, "first", { devSeed: true });
        vi.advanceTimersByTime(TICK_MS * 0.4);
        const second = startGame(host, "second", { devSeed: true });
        expect(second.startTime - first.startTime).toBe(TICK_MS * 0.4);
        expect([first.currentTime, second.currentTime]).toEqual([1, 1]);
        vi.advanceTimersByTime(TICK_MS * 0.6); // first's tick 1 is due, second's not yet
        expect([first.currentTime, second.currentTime]).toEqual([2, 1]);
        vi.advanceTimersByTime(TICK_MS * 0.4);
        expect([first.currentTime, second.currentTime]).toEqual([2, 2]);
        host.stop();
    });

    it("starts ticking a game when an order starts it, and stops when it ends", () => {
        const host = newHost();
        host.start();
        const id = host.create("test-seed");
        const game = host.getGame(id)!;
        expect(vi.getTimerCount()).toBe(0);
        game.config.PLAYERS_MAX = 1;
        host.applyOrder(id, null, { kind: "join", name: "Ada", race: Race.RACE0 });
        host.applyOrder(id, 0, { kind: "settle", islandId: 0, x: 12, y: 12 });
        expect(game.status).toBe(GameStatus.PLAY);
        expect(game.startTime).toBe(Date.now());
        expect(game.currentTime).toBe(1);
        setStatus(game, GameStatus.END);
        vi.advanceTimersByTime(TICK_MS);
        expect(game.currentTime).toBe(1);
        expect(vi.getTimerCount()).toBe(0);
        host.stop();
    });

    it("waits a tick after a failed tick before trying again", () => {
        const host = newHost();
        const game = playing(host, "broken");
        const islands = game.islands;
        game.islands = null as unknown as Game["islands"];
        host.start();
        expect(game.currentTime).toBe(0);
        game.islands = islands;
        vi.advanceTimersByTime(TICK_MS - 1);
        expect(game.currentTime).toBe(0);
        vi.advanceTimersByTime(1);
        expect(game.currentTime).toBe(2); // the failed tick and the one due now
        host.stop();
    });

    it("goes on from now with a restored game, without playing the ticks it missed", () => {
        const host = newHost();
        host.start();
        const id = host.create("saved", { devSeed: true });
        vi.advanceTimersByTime(TICK_MS * 2);
        const snapshot = host.snapshot(id);
        expect(snapshot.state.currentTime).toBe(3);

        vi.advanceTimersByTime(TICK_MS * 10 + TICK_MS / 2);
        host.restore(snapshot);
        const restored = host.getGame(id)!;
        expect(restored.currentTime).toBe(4);
        expect(restored.startTime).toBe(Date.now() - TICK_MS * 3);
        vi.advanceTimersByTime(TICK_MS);
        expect(restored.currentTime).toBe(5);
        expect(vi.getTimerCount()).toBe(1); // the replaced game's timer is gone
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
