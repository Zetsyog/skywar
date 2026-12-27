import seedrandom from "seedrandom";
import { GameStatus, PlayerStatus, TECHNOLOGIES, type GameEvent, type Race } from "@skywar/common";
import { getLogger } from "./log.ts";
import type { Game, GameConfig, GameRecords, Island, Player } from "./state.ts";
import { generateWorld } from "./worldGenerator.ts";

const logger = getLogger("Game");

/**
 * Create a game and generate its world. Deterministic for a given seed and config.
 */
export function createGame(id: number, seed: string, config: GameConfig): Game {
    const rng = seedrandom(seed, { state: true });
    const { islands, mapWidth, mapHeight } = generateWorld(rng, config);
    const game: Game = {
        id,
        seed,
        config,
        rngState: rng.state(),
        status: GameStatus.INSTALL,
        startTime: 0,
        mapWidth,
        mapHeight,
        currentTime: 0,
        nextUnitId: 0,
        nextBuildingId: 0,
        nextProductionId: 0,
        nextTravelId: 0,
        nextFightId: 0,
        nextChatId: 0,
        players: [],
        islands,
        travels: [],
        events: [],
        outbox: { chat: [], fights: [] },
    };
    // The world is installed: the game waits for its players
    setStatus(game, GameStatus.WAIT);
    return game;
}

/**
 * Take the records the game made since the last call, to keep them in its history
 * @returns the records, oldest first; the game's outbox is empty after
 */
export function takeRecords(game: Game): GameRecords {
    const records = game.outbox;
    game.outbox = { chat: [], fights: [] };
    return records;
}

/**
 * Run fn with the game's random generator, then save the generator's state
 * back into the game, so the sequence carries on after a save and restore.
 */
export function withRng<T>(game: Game, fn: (rng: seedrandom.PRNG) => T): T {
    const rng = seedrandom("", { state: game.rngState });
    const result = fn(rng);
    game.rngState = rng.state();
    return result;
}

export function newUnitId(game: Game): number {
    return game.nextUnitId++;
}

export function newBuildingId(game: Game): number {
    return game.nextBuildingId++;
}

export function newProductionId(game: Game): number {
    return game.nextProductionId++;
}

export function newTravelId(game: Game): number {
    return game.nextTravelId++;
}

export function newFightId(game: Game): number {
    return game.nextFightId++;
}

/**
 * Record a game event (archive/web/src/GEvent.hx)
 */
export function addGameEvent(game: Game, event: GameEvent) {
    game.events.push(event);
}

/** The status a game may move to from each status (`_GameMode`: INSTALL → WAIT → PLAY → END) */
const NEXT_STATUS: Readonly<Record<GameStatus, readonly GameStatus[]>> = {
    [GameStatus.INSTALL]: [GameStatus.WAIT],
    [GameStatus.WAIT]: [GameStatus.PLAY, GameStatus.END],
    [GameStatus.PLAY]: [GameStatus.END],
    [GameStatus.END]: [],
};

/**
 * Move the game on: INSTALL → WAIT → PLAY → END, or WAIT → END for a game that never started.
 * Setting the current status again does nothing.
 * @throws Error for any other change: the rules never ask for one
 */
export function setStatus(game: Game, status: GameStatus) {
    if (status === game.status) return;
    if (!NEXT_STATUS[game.status].includes(status)) {
        throw new Error(
            `game ${game.id.toString()} cannot go from status ${GameStatus[game.status]} to ${GameStatus[status]}`,
        );
    }
    game.status = status;
    logger.info("game %d: %s", game.id, GameStatus[status]);
}

export function getIsland(game: Game, id: number): Island | undefined {
    return game.islands.find((island) => island.id === id);
}

export function getPlayer(game: Game, id: number): Player | undefined {
    return game.players.find((player) => player.id === id);
}

export function ownerOf(game: Game, island: Island): Player | undefined {
    return island.ownerId === null ? undefined : getPlayer(game, island.ownerId);
}

export function ownedIslands(game: Game, playerId: number): Island[] {
    return game.islands.filter((island) => island.ownerId === playerId);
}

/**
 * Add a player with the starting resources of the game's config.
 * Every technology of its race is queued, in the research screen order.
 */
export function addPlayer(game: Game, name: string, race: Race): Player {
    const player: Player = {
        // After every other player's: unique even when a player left before the start
        id: game.players.reduce((next, p) => Math.max(next, p.id + 1), 0),
        name,
        race,
        status: PlayerStatus.ALIVE,
        material: game.config.START_MATERIAL,
        ether: game.config.START_ETHER,
        power: 0,
        frags: 0,
        technologies: [],
        disabledTechnologies: [],
        research: TECHNOLOGIES.filter((def) => def.race === race).map((def) => ({
            technology: def.type,
            progress: 0,
        })),
        researchModels: [],
        memory: {},
    };
    game.players.push(player);
    return player;
}

/**
 * Set player as owner of given island
 */
export function attachIslandToPlayer(game: Game, playerId: number, islandId: number): boolean {
    const player = getPlayer(game, playerId);
    const island = getIsland(game, islandId);
    if (!player || !island) {
        logger.warn("cannot attach island %d to player %d", islandId, playerId);
        return false;
    }

    if (island.ownerId !== null) {
        logger.warn("island %d already has an owner", islandId);
        return false;
    }

    island.ownerId = player.id;
    island.population = 1;
    island.lastPopulationGainTick = game.currentTime;
    return true;
}
