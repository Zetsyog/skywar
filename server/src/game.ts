import seedrandom from "seedrandom";
import { GameStatus, PlayerStatus, type GameEvent, type Race } from "@skywar/common";
import { getLogger } from "./logger.ts";
import type { Game, GameConfig, Island, Player } from "./state.ts";
import { generateWorld } from "./worldGenerator.ts";

const logger = getLogger("Game");

/**
 * Create a game and generate its world. Deterministic for a given seed and config.
 */
export function createGame(id: number, seed: string, config: GameConfig): Game {
    const rng = seedrandom(seed, { state: true });
    const { islands, mapWidth, mapHeight } = generateWorld(rng, config);
    return {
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
        nextTravelId: 0,
        nextFightId: 0,
        players: [],
        islands,
        travels: [],
        fights: [],
        events: [],
    };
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

export function setStatus(game: Game, status: GameStatus) {
    // TODO(phase-4): check allowed transitions
    game.status = status;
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
 * Add a player with the starting resources of the game's config
 */
export function addPlayer(game: Game, name: string, race: Race): Player {
    const player: Player = {
        id: game.players.length,
        name,
        race,
        status: PlayerStatus.ALIVE,
        material: game.config.START_MATERIAL,
        ether: game.config.START_ETHER,
        power: 0,
        frags: 0,
        researchBonus: 0,
        technologies: [],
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
