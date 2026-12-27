import { GameStatus, type Order, type PlayerStatus, type Race } from "@skywar/common";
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
    ranking,
    seedDevGame,
    takeRecords,
    tick,
} from "@skywar/engine";
import { getLogger } from "../logger.ts";
import { type GameHistory, InMemoryHistory } from "./history.ts";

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

/**
 * A game as it can be saved and hosted again. Its chat and fights are not in it: they are in the history, which
 * must be the game's as it was then
 */
export interface GameSnapshot {
    state: Game;
    /** A dev game: a request without a player is player 0's */
    devGame: boolean;
}

/** A player of a game that ended, as it was at the end */
export interface EndedPlayer {
    playerId: number;
    race: Race;
    status: PlayerStatus;
    frags: number;
    power: number;
    /** Islands owned at the end */
    islands: number;
}

/** How a game ended: its players from first to last (`ranking` in the engine's rules/lifecycle.ts) */
export interface GameEnd {
    gameId: number;
    players: EndedPlayer[];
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
    /** @returns the ids of the games hosted, in the order they came */
    gameIds(): number[];
    isDevGame(gameId: number): boolean;
    hasPlayer(gameId: number, playerId: number): boolean;
    /**
     * @returns a tag of the game's state, which changes whenever the game may have changed (a tick, an order, a
     * restore) and is never given twice by this host or another: a view of the game is the same as long as it is
     */
    revision(gameId: number): string;
    /**
     * Apply a player's order, and tell the game's subscribers when it was accepted
     * @throws GameRuleError when the rules refuse it
     */
    applyOrder(gameId: number, playerId: number | null, order: JoinOrder): { playerId: number };
    applyOrder(gameId: number, playerId: number | null, order: Order): OrderResult;
    /** @returns what the player sees of the game. Views are shared between callers until the game changes: do not change them. */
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
    /**
     * Be told when a game ends, once per game: not for a game restored already ended
     * @returns the function that stops it
     */
    onGameEnded(listener: (end: GameEnd) => void): () => void;
    /** @returns a copy of the game, to save */
    snapshot(gameId: number): GameSnapshot;
    /** Host a saved game again, in place of the game of the same id if there is one */
    restore(snapshot: GameSnapshot): void;
    /** Start ticking the games: each from its own start, every TICK_DURATION of its config */
    start(): void;
    /** Stop ticking the games */
    stop(): void;
}

export interface InProcessGameHostOptions {
    /** Most games hosted at once */
    poolSize: number;
    /** Gives the id of each new game; counts from 0 by default */
    newGameId?: () => number;
    /** Where the games' chat and fights go; in memory by default */
    history?: GameHistory;
}

/**
 * The games in memory, ticked on this event loop. Each running game has its own timer: tick n of a game is due
 * `startTime + n * TICK_DURATION`, so games that started at different times tick at different times.
 */
export class InProcessGameHost implements GameHost {
    private readonly games = new Map<number, Game>();
    /** Games seeded for development */
    private readonly devGames = new Set<number>();
    private readonly listeners = new Map<number, Set<(update: GameUpdate) => void>>();
    private readonly endListeners = new Set<(end: GameEnd) => void>();
    /** The games whose end was told, or that came ended */
    private readonly ended = new Set<number>();
    /** The revision of each game: a number counted across the games of the host */
    private readonly revisions = new Map<number, number>();
    private lastRevision = 0;
    /** Tells this host's revisions apart from those of another host, or of this one before a restart */
    private readonly epoch = `${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 4).toString(36)}`;
    /** The views of each game at its revision, by request and player */
    private readonly viewCache = new Map<number, Map<string, Views[ViewRequest["kind"]] | undefined>>();
    private readonly config: GameConfig;
    private readonly poolSize: number;
    private readonly newGameId: () => number;
    private readonly history: GameHistory;
    /** The next tick of each running game, while the host runs */
    private readonly timers = new Map<number, NodeJS.Timeout>();
    private running = false;

    /** @param config given to every new game */
    constructor(config: GameConfig, options: InProcessGameHostOptions) {
        this.config = config;
        this.poolSize = options.poolSize;
        let next = 0;
        this.newGameId = options.newGameId ?? (() => next++);
        this.history = options.history ?? new InMemoryHistory();
    }

    create(seed: string, options: CreateGameOptions = {}): number {
        if (this.games.size >= this.poolSize) throw new Error("Game pool is full");
        const game = createGame(this.newGameId(), seed, { ...this.config });
        if (options.devSeed) {
            seedDevGame(game);
            this.devGames.add(game.id);
        }
        this.keepRecords(game);
        this.games.set(game.id, game);
        this.changed(game.id);
        logger.info("game %d started (seed %s, %d islands)", game.id, seed, game.islands.length);
        this.schedule(game);
        return game.id;
    }

    has(gameId: number): boolean {
        return this.games.has(gameId);
    }

    gameIds(): number[] {
        return [...this.games.keys()];
    }

    isDevGame(gameId: number): boolean {
        return this.devGames.has(gameId);
    }

    hasPlayer(gameId: number, playerId: number): boolean {
        return getPlayer(this.game(gameId), playerId) !== undefined;
    }

    revision(gameId: number): string {
        this.game(gameId);
        return `${this.epoch}-${(this.revisions.get(gameId) ?? 0).toString(36)}`;
    }

    applyOrder(gameId: number, playerId: number | null, order: JoinOrder): { playerId: number };
    applyOrder(gameId: number, playerId: number | null, order: Order): OrderResult;
    applyOrder(gameId: number, playerId: number | null, order: Order): OrderResult {
        const game = this.game(gameId);
        let result: OrderResult;
        try {
            result = applyOrder(game, playerId, order);
        } catch (e) {
            // A refused order changes nothing, if the rules check before they act: do not count on it
            this.keepRecords(game);
            this.changed(gameId);
            throw e;
        }
        this.keepRecords(game);
        this.publish(game);
        this.schedule(game);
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
        let views = this.viewCache.get(gameId);
        if (!views) {
            views = new Map();
            this.viewCache.set(gameId, views);
        }
        const key = `${JSON.stringify(request)}/${String(playerId)}`;
        if (views.has(key)) return views.get(key);
        const view = buildView(game, this.history, playerId, request);
        views.set(key, view);
        return view;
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

    onGameEnded(listener: (end: GameEnd) => void): () => void {
        this.endListeners.add(listener);
        return () => {
            this.endListeners.delete(listener);
        };
    }

    snapshot(gameId: number): GameSnapshot {
        return { state: structuredClone(this.game(gameId)), devGame: this.devGames.has(gameId) };
    }

    restore(snapshot: GameSnapshot): void {
        const game = structuredClone(snapshot.state);
        if (!this.games.has(game.id) && this.games.size >= this.poolSize) throw new Error("Game pool is full");
        this.unschedule(game.id);
        if (game.startTime !== 0) {
            // The ticks missed while the game was not hosted are not played: it goes on from now
            game.startTime = Math.max(game.startTime, Date.now() - game.currentTime * tickMs(game));
        }
        this.games.set(game.id, game);
        this.keepRecords(game);
        // Its end was told by the host that saved it
        if (game.status === GameStatus.END) this.ended.add(game.id);
        if (snapshot.devGame) this.devGames.add(game.id);
        else this.devGames.delete(game.id);
        logger.info("game %d restored at tick %d", game.id, game.currentTime);
        this.publish(game);
        this.schedule(game);
    }

    /**
     * Advance every running game by one tick, now: for the tests, which run the clock themselves. An error in one
     * game is logged and does not stop the others (or the process).
     */
    update() {
        for (const game of this.games.values()) {
            if (game.status === GameStatus.PLAY) this.tickGame(game);
        }
    }

    start() {
        this.running = true;
        for (const game of this.games.values()) this.schedule(game);
    }

    stop() {
        this.running = false;
        for (const id of [...this.timers.keys()]) this.unschedule(id);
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

    /**
     * Tick a running game that has no timer yet. Its first tick is now, which is its start time; a game restored
     * keeps its start time.
     */
    private schedule(game: Game) {
        if (!this.running || game.status !== GameStatus.PLAY || this.timers.has(game.id)) return;
        if (game.startTime === 0) game.startTime = Date.now();
        this.run(game.id);
    }

    private unschedule(gameId: number) {
        clearTimeout(this.timers.get(gameId));
        this.timers.delete(gameId);
    }

    /**
     * Play the ticks of the game that are due, then wait for the next one. Ticks are scheduled against the wall
     * clock so they do not drift, and the ticks missed while the process was busy are caught up. After a failed
     * tick it waits one tick before trying again, instead of trying again at once.
     */
    private run(gameId: number) {
        this.timers.delete(gameId);
        const game = this.games.get(gameId);
        if (!game || !isPlaying(game)) return;
        const ms = tickMs(game);
        const due = Math.floor((Date.now() - game.startTime) / ms) + 1;
        let failed = false;
        while (!failed && game.currentTime < due && isPlaying(game)) failed = !this.tickGame(game);
        // A tick may end the game
        if (!isPlaying(game)) return;
        const delay = failed ? ms : game.startTime + game.currentTime * ms - Date.now();
        this.timers.set(
            gameId,
            setTimeout(() => {
                this.run(gameId);
            }, delay),
        );
    }

    /** @returns whether the tick went through; a failed one is logged */
    private tickGame(game: Game): boolean {
        try {
            if (game.startTime === 0) game.startTime = Date.now();
            tick(game);
            this.keepRecords(game);
            this.publish(game);
            return true;
        } catch (e) {
            // What the tick did before it failed stays
            this.keepRecords(game);
            this.changed(game.id);
            logger.error("game %d: tick %d failed: %s", game.id, game.currentTime, e instanceof Error ? e.stack : e);
            return false;
        }
    }

    /** Move what the game recorded to its history */
    private keepRecords(game: Game) {
        this.history.append(game.id, takeRecords(game));
    }

    /** The game may have changed: give it a new revision, and forget its views */
    private changed(gameId: number) {
        this.revisions.set(gameId, ++this.lastRevision);
        this.viewCache.delete(gameId);
    }

    /** Tell the game's subscribers it changed */
    private publish(game: Game) {
        this.changed(game.id);
        const update = gameUpdate(game);
        for (const listener of this.listeners.get(game.id) ?? []) listener(update);
        if (game.status === GameStatus.END && !this.ended.has(game.id)) {
            this.ended.add(game.id);
            const end = gameEnd(game);
            for (const listener of this.endListeners) {
                try {
                    listener(end);
                } catch (e) {
                    logger.error("game %d: an end listener failed: %s", game.id, e instanceof Error ? e.stack : e);
                }
            }
        }
    }
}

function gameEnd(game: Game): GameEnd {
    return {
        gameId: game.id,
        players: ranking(game.players).map((p) => ({
            playerId: p.id,
            race: p.race,
            status: p.status,
            frags: p.frags,
            power: p.power,
            islands: game.islands.filter((i) => i.ownerId === p.id).length,
        })),
    };
}

/** What a game's subscribers are told: public, so it needs no player */
function gameUpdate(game: Game): GameUpdate {
    return { tick: game.currentTime, status: game.status };
}

/** The length of a tick of the game, in ms */
function tickMs(game: Game): number {
    return game.config.TICK_DURATION * 1000;
}

/** Read the status afresh: a tick changes it, which narrowing does not know */
function isPlaying(game: Game): boolean {
    return game.status === GameStatus.PLAY;
}

/** @returns the document the request gives, computed afresh */
function buildView(
    game: Game,
    history: GameHistory,
    playerId: number | null,
    request: ViewRequest,
): Views[ViewRequest["kind"]] | undefined {
    const player = playerId === null ? undefined : getPlayer(game, playerId);
    switch (request.kind) {
        case "game":
            return gameView(game, player, history.chat(game.id));
        case "island": {
            const island = getIsland(game, request.islandId);
            return island && islandView(game, island, player);
        }
        case "chat":
            if (!player) throw new Error("the chat view needs a player of the game");
            return chatView(history.chat(game.id), player, request.since);
        case "fight": {
            const fight = history.fight(game.id, request.fightId);
            return (player && fight && fightView(fight, player)) ?? undefined;
        }
    }
}
