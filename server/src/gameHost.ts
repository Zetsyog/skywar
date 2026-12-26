import { GameStatus, type Order } from "@skywar/common";
import {
    applyOrder,
    chatView,
    createGame,
    fightView,
    type Game,
    type GameConfig,
    gameView,
    getIsland,
    getPlayer,
    islandView,
    type OrderResult,
    seedDevGame,
    tick,
} from "@skywar/engine";
import { getLogger } from "./logger.ts";

const logger = getLogger("GameHost");

/** Sent to the clients of a game when it changes: it says nothing a player could not see */
export interface GameUpdate {
    tick: number;
    status: GameStatus;
}

type JoinOrder = Extract<Order, { kind: "join" }>;

/** What a player may ask to see of a game */
export type ViewRequest =
    | { kind: "game" }
    | { kind: "island"; islandId: number }
    /** The chat messages after `since` (-1 for all) */
    | { kind: "chat"; since: number }
    | { kind: "fight"; fightId: number };

/** The document each view request gives */
export interface Views {
    game: ReturnType<typeof gameView>;
    island: ReturnType<typeof islandView>;
    chat: ReturnType<typeof chatView>;
    fight: NonNullable<ReturnType<typeof fightView>>;
}

/** A game as it can be saved and hosted again */
export interface GameSnapshot {
    state: Game;
    /** A dev game: a request without a player is player 0's */
    devGame: boolean;
}

export interface CreateGameOptions {
    /** Create fake players, give player 0 the first island and a starting fleet */
    devSeed?: boolean;
}

/**
 * Where the games live and run. The HTTP routes and the platform only see this, so the games can move to a worker
 * thread or another process without them changing. Unknown game ids are a programming error (check with `has`),
 * except in `applyOrder` and `view`, whose refusals are the rules'.
 */
export interface GameHost {
    /** Create a game, waiting for its players (a dev game starts at once) @returns its id */
    create(seed: string, options?: CreateGameOptions): number;
    has(gameId: number): boolean;
    isDevGame(gameId: number): boolean;
    hasPlayer(gameId: number, playerId: number): boolean;
    /**
     * Apply a player's order, and tell the game's subscribers when it was accepted
     * @throws GameRuleError when the rules refuse it
     */
    applyOrder(gameId: number, playerId: number | null, order: JoinOrder): { playerId: number };
    applyOrder(gameId: number, playerId: number | null, order: Order): OrderResult;
    /** @returns what the player sees of the game */
    view(gameId: number, playerId: number | null, request: { kind: "game" }): Views["game"];
    /** @returns what the player sees of the island, or undefined when there is no such island */
    view(
        gameId: number,
        playerId: number | null,
        request: { kind: "island"; islandId: number },
    ): Views["island"] | undefined;
    /** @returns the chat messages the player reads; the player must be in the game */
    view(gameId: number, playerId: number, request: { kind: "chat"; since: number }): Views["chat"];
    /** @returns the fight, or undefined when there is no such fight for the player */
    view(gameId: number, playerId: number, request: { kind: "fight"; fightId: number }): Views["fight"] | undefined;
    /**
     * Follow the game: the listener gets its current state at once, then every tick and every accepted order
     * @returns the function that stops it
     */
    subscribe(gameId: number, listener: (update: GameUpdate) => void): () => void;
    /** @returns a copy of the game, to save */
    snapshot(gameId: number): GameSnapshot;
    /** Host a saved game again, in place of the game of the same id if there is one */
    restore(snapshot: GameSnapshot): void;
    /** Start ticking the games */
    start(): void;
    /** Stop ticking the games */
    stop(): void;
}

export interface InProcessGameHostOptions {
    /** Most games hosted at once */
    poolSize: number;
    /** Gives the id of each new game; counts from 0 by default */
    newGameId?: () => number;
}

/** The games in memory, ticked on this event loop */
export class InProcessGameHost implements GameHost {
    private readonly games = new Map<number, Game>();
    /** Games seeded for development */
    private readonly devGames = new Set<number>();
    private readonly listeners = new Map<number, Set<(update: GameUpdate) => void>>();
    private readonly config: GameConfig;
    private readonly poolSize: number;
    private readonly newGameId: () => number;
    private timer: NodeJS.Timeout | undefined;

    /** @param config given to every new game */
    constructor(config: GameConfig, options: InProcessGameHostOptions) {
        this.config = config;
        this.poolSize = options.poolSize;
        let next = 0;
        this.newGameId = options.newGameId ?? (() => next++);
    }

    create(seed: string, options: CreateGameOptions = {}): number {
        if (this.games.size >= this.poolSize) throw new Error("Game pool is full");
        const game = createGame(this.newGameId(), seed, { ...this.config });
        if (options.devSeed) {
            seedDevGame(game);
            this.devGames.add(game.id);
        }
        this.games.set(game.id, game);
        logger.info("game %d started (seed %s, %d islands)", game.id, seed, game.islands.length);
        return game.id;
    }

    has(gameId: number): boolean {
        return this.games.has(gameId);
    }

    isDevGame(gameId: number): boolean {
        return this.devGames.has(gameId);
    }

    hasPlayer(gameId: number, playerId: number): boolean {
        return getPlayer(this.game(gameId), playerId) !== undefined;
    }

    applyOrder(gameId: number, playerId: number | null, order: JoinOrder): { playerId: number };
    applyOrder(gameId: number, playerId: number | null, order: Order): OrderResult;
    applyOrder(gameId: number, playerId: number | null, order: Order): OrderResult {
        const game = this.game(gameId);
        const result = applyOrder(game, playerId, order);
        this.publish(game);
        return result;
    }

    view(gameId: number, playerId: number | null, request: { kind: "game" }): Views["game"];
    view(
        gameId: number,
        playerId: number | null,
        request: { kind: "island"; islandId: number },
    ): Views["island"] | undefined;
    view(gameId: number, playerId: number, request: { kind: "chat"; since: number }): Views["chat"];
    view(gameId: number, playerId: number, request: { kind: "fight"; fightId: number }): Views["fight"] | undefined;
    view(gameId: number, playerId: number | null, request: ViewRequest): Views[ViewRequest["kind"]] | undefined {
        const game = this.game(gameId);
        const player = playerId === null ? undefined : getPlayer(game, playerId);
        switch (request.kind) {
            case "game":
                return gameView(game, player);
            case "island": {
                const island = getIsland(game, request.islandId);
                return island && islandView(game, island, player);
            }
            case "chat":
                if (!player) throw new Error("the chat view needs a player of the game");
                return chatView(game, player, request.since);
            case "fight": {
                const fight = game.fights.find((f) => f.id === request.fightId);
                return (player && fight && fightView(fight, player)) ?? undefined;
            }
        }
    }

    subscribe(gameId: number, listener: (update: GameUpdate) => void): () => void {
        const game = this.game(gameId);
        let listeners = this.listeners.get(gameId);
        if (!listeners) {
            listeners = new Set();
            this.listeners.set(gameId, listeners);
        }
        listeners.add(listener);
        listener(gameUpdate(game));
        return () => {
            listeners.delete(listener);
            if (listeners.size === 0) this.listeners.delete(gameId);
        };
    }

    snapshot(gameId: number): GameSnapshot {
        return { state: structuredClone(this.game(gameId)), devGame: this.devGames.has(gameId) };
    }

    restore(snapshot: GameSnapshot): void {
        const game = structuredClone(snapshot.state);
        if (!this.games.has(game.id) && this.games.size >= this.poolSize) throw new Error("Game pool is full");
        this.games.set(game.id, game);
        if (snapshot.devGame) this.devGames.add(game.id);
        else this.devGames.delete(game.id);
        logger.info("game %d restored at tick %d", game.id, game.currentTime);
        this.publish(game);
    }

    /**
     * Advance every running game by one tick. An error in one game is logged
     * and does not stop the others (or the process).
     */
    update() {
        for (const game of this.games.values()) {
            if (game.status !== GameStatus.PLAY) continue;
            try {
                tick(game);
                this.publish(game);
            } catch (e) {
                logger.error(
                    "game %d: tick %d failed: %s",
                    game.id,
                    game.currentTime,
                    e instanceof Error ? e.stack : e,
                );
            }
        }
    }

    /**
     * Run update() every TICK_DURATION seconds. Ticks are scheduled against
     * the wall clock so they do not drift, and missed ticks are caught up.
     */
    start() {
        const tickMs = this.config.TICK_DURATION * 1000;
        const origin = Date.now();
        let ticks = 0;
        const loop = () => {
            const due = Math.floor((Date.now() - origin) / tickMs) + 1;
            while (ticks < due) {
                this.update();
                ticks++;
            }
            this.timer = setTimeout(loop, origin + ticks * tickMs - Date.now());
        };
        loop();
    }

    stop() {
        clearTimeout(this.timer);
        this.timer = undefined;
    }

    /**
     * The game itself, for the tests and the tools of this process only: the routes and the platform go through
     * the GameHost methods
     */
    getGame(gameId: number): Game | undefined {
        return this.games.get(gameId);
    }

    private game(gameId: number): Game {
        const game = this.games.get(gameId);
        if (!game) throw new Error(`no game ${gameId.toString()} in this host`);
        return game;
    }

    private publish(game: Game) {
        const update = gameUpdate(game);
        for (const listener of this.listeners.get(game.id) ?? []) listener(update);
    }
}

/** What a game's subscribers are told: public, so it needs no player */
function gameUpdate(game: Game): GameUpdate {
    return { tick: game.currentTime, status: game.status };
}
