import { GameStatus, type Order, PlayerStatus, type Race } from "@skywar/common";
import {
    applyOrder,
    chatView,
    createGame,
    endGame,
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
    /** When the game was created, in ms since the epoch */
    createdAt: number;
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

/** What a game's life brings that the platform tells its players about */
export type LifeEvent =
    /** It has its players: it runs */
    | { kind: "started"; gameId: number }
    /** A player lost everything before the end */
    | { kind: "defeated"; gameId: number; playerId: number }
    /** A player gave up before the end */
    | { kind: "gaveUp"; gameId: number; playerId: number }
    /** Its creator cancelled it before it started */
    | { kind: "cancelled"; gameId: number }
    /** It was played to its end */
    | { kind: "ended"; gameId: number; end: GameEnd };

/** A game waiting for its players, as the game browser lists it */
export interface OpenGame {
    gameId: number;
    /** The creator first, then as they joined */
    players: { playerId: number; name: string; race: Race; settled: boolean }[];
    playersMax: number;
    islands: number;
    /** In seconds */
    tickDuration: number;
    /** When it was created, in ms since the epoch */
    createdAt: number;
}

export interface CreateGameOptions {
    /** Create fake players, give player 0 the first island and a starting fleet */
    devSeed?: boolean;
    /** The game's own settings, over the host's config */
    config?: Partial<GameConfig>;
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
    status(gameId: number): GameStatus;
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
     * Be told when a game ends, once per game: not for a game restored already ended, nor for one cancelled
     * @returns the function that stops it
     */
    onGameEnded(listener: (end: GameEnd) => void): () => void;
    /**
     * Be told of each step of a game's life, once each: not of those it had taken before it was restored
     * @returns the function that stops it
     */
    onLifeEvent(listener: (event: LifeEvent) => void): () => void;
    /** @returns the games waiting for their players, but the dev games, by id */
    openGames(): OpenGame[];
    /**
     * End the game now, as an admin stops it (`endGame` in the engine): a running game ends with its ranking as it
     * is, a waiting one as cancelled; its subscribers and life listeners are told
     * @throws GameRuleError when it has already ended
     */
    end(gameId: number): void;
    /**
     * Stop hosting a game that ended, e.g. once it is saved, or that no one joined yet. With `force`, any game: an
     * admin deletes it.
     */
    remove(gameId: number, options?: { force?: boolean }): void;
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
    /** When each game was created, in ms since the epoch: not part of the engine.s state */
    private readonly createdAt = new Map<number, number>();
    private readonly listeners = new Map<number, Set<(update: GameUpdate) => void>>();
    private readonly lifeListeners = new Set<(event: LifeEvent) => void>();
    /** What was told of each game's life: its status, and its players defeated */
    private readonly told = new Map<number, ReturnType<typeof lifeOf>>();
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
        const game = createGame(this.newGameId(), seed, { ...this.config, ...options.config });
        if (options.devSeed) {
            seedDevGame(game);
            this.devGames.add(game.id);
        }
        this.keepRecords(game);
        this.games.set(game.id, game);
        this.createdAt.set(game.id, Date.now());
        this.told.set(game.id, lifeOf(game));
        this.changed(game.id);
        logger.info("game %d created (seed %s, %d islands)", game.id, seed, game.islands.length);
        this.schedule(game);
        return game.id;
    }

    has(gameId: number): boolean {
        return this.games.has(gameId);
    }

    gameIds(): number[] {
        return [...this.games.keys()];
    }

    status(gameId: number): GameStatus {
        return this.game(gameId).status;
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
        return this.onLifeEvent((event) => {
            if (event.kind === "ended") listener(event.end);
        });
    }

    onLifeEvent(listener: (event: LifeEvent) => void): () => void {
        this.lifeListeners.add(listener);
        return () => {
            this.lifeListeners.delete(listener);
        };
    }

    openGames(): OpenGame[] {
        const open: OpenGame[] = [];
        for (const game of this.games.values()) {
            if (game.status !== GameStatus.WAIT || this.devGames.has(game.id)) continue;
            open.push({
                gameId: game.id,
                players: [...game.players]
                    .sort((a, b) => a.id - b.id)
                    .map((p) => ({
                        playerId: p.id,
                        name: p.name,
                        race: p.race,
                        settled: game.islands.some((i) => i.ownerId === p.id),
                    })),
                playersMax: game.config.PLAYERS_MAX,
                islands: game.islands.length,
                tickDuration: game.config.TICK_DURATION,
                createdAt: this.createdAt.get(game.id) ?? Date.now(),
            });
        }
        return open.sort((a, b) => a.gameId - b.gameId);
    }

    end(gameId: number): void {
        const game = this.game(gameId);
        try {
            endGame(game);
        } finally {
            this.keepRecords(game);
            this.publish(game);
        }
    }

    remove(gameId: number, options: { force?: boolean } = {}): void {
        const game = this.game(gameId);
        if (!options.force && game.status !== GameStatus.END && game.players.length > 0) {
            throw new Error(`game ${gameId.toString()} has players and has not ended`);
        }
        this.unschedule(gameId);
        this.games.delete(gameId);
        this.devGames.delete(gameId);
        this.told.delete(gameId);
        this.createdAt.delete(gameId);
        this.revisions.delete(gameId);
        this.viewCache.delete(gameId);
        this.listeners.delete(gameId);
        logger.info("game %d no longer hosted", gameId);
    }

    snapshot(gameId: number): GameSnapshot {
        return {
            state: structuredClone(this.game(gameId)),
            devGame: this.devGames.has(gameId),
            createdAt: this.createdAt.get(gameId) ?? Date.now(),
        };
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
        this.createdAt.set(game.id, snapshot.createdAt);
        // What it went through was told by the host that saved it
        this.told.set(game.id, lifeOf(game));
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
        for (const event of this.lifeEvents(game)) {
            for (const listener of this.lifeListeners) {
                try {
                    listener(event);
                } catch (e) {
                    logger.error(
                        "game %d: a %s listener failed: %s",
                        game.id,
                        event.kind,
                        e instanceof Error ? e.stack : e,
                    );
                }
            }
        }
    }

    /** @returns what the game went through since it was last told, which is now told */
    private lifeEvents(game: Game): LifeEvent[] {
        const before = this.told.get(game.id) ?? lifeOf(game);
        const now = lifeOf(game);
        this.told.set(game.id, now);
        const events: LifeEvent[] = [];
        const gameId = game.id;
        if (before.status === GameStatus.WAIT && now.status === GameStatus.PLAY)
            events.push({ kind: "started", gameId });
        if (now.status === GameStatus.PLAY) {
            for (const playerId of now.defeated) {
                if (!before.defeated.has(playerId)) events.push({ kind: "defeated", gameId, playerId });
            }
            for (const playerId of now.gaveUp) {
                if (!before.gaveUp.has(playerId)) events.push({ kind: "gaveUp", gameId, playerId });
            }
        }
        if (now.status === GameStatus.END && before.status !== GameStatus.END) {
            // A game ends from WAIT only when it is cancelled; the losers of the last tick are told by the end
            events.push(
                before.status === GameStatus.WAIT
                    ? { kind: "cancelled", gameId }
                    : { kind: "ended", gameId, end: gameEnd(game) },
            );
        }
        return events;
    }
}

/** Where the game is in its life: its status, and its players defeated and those who gave up */
function lifeOf(game: Game): { status: GameStatus; defeated: Set<number>; gaveUp: Set<number> } {
    const playersThat = (status: PlayerStatus) =>
        new Set(game.players.filter((p) => p.status === status).map((p) => p.id));
    return {
        status: game.status,
        defeated: playersThat(PlayerStatus.DEAD),
        gaveUp: playersThat(PlayerStatus.ABANDON),
    };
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
