/**
 * A game's life: players join and settle on a start island, the game starts once it has
 * every player, players die or give up, and the game ends when one is left. The server
 * code is not in the archive: these rules come from the protocol (`StartThere`, `Settled`,
 * `GameEnded`) and are partly inferred (docs/ROADMAP.md, Game lifecycle).
 */
import {
    BuildingType,
    CREATOR_ID,
    GameEventKind,
    GameStatus,
    MAX_PLAYER_NAME,
    PlayerStatus,
    Race,
    type PlayerInfo,
} from "@skywar/common";
import { addGameEvent, addPlayer, attachIslandToPlayer, ownedIslands, setStatus } from "../game.ts";
import { fleetOf } from "../island.ts";
import { getLogger } from "../log.ts";
import type { Game, Player } from "../state.ts";
import { placeFinishedBuilding } from "./buildings.ts";
import { killPlayer } from "./death.ts";
import { GameRuleError } from "./errors.ts";
import { requireIsland, requirePlayer } from "./fleet.ts";
import { checkBuildingPlacement } from "./placement.ts";

const logger = getLogger("lifecycle");

/** Longest player name */
export const MAX_NAME_LENGTH = MAX_PLAYER_NAME;

/**
 * @returns whether the player still has something in the game: an island, or a unit
 * stationed or in flight
 */
export function hasPresence(game: Game, player: Player): boolean {
    return (
        ownedIslands(game, player.id).length > 0 ||
        game.islands.some((island) => fleetOf(island, player.id) !== undefined) ||
        game.travels.some((travel) => travel.ownerId === player.id)
    );
}

/** @returns whether the player has taken a start island */
export function isSettled(game: Game, player: Player): boolean {
    return ownedIslands(game, player.id).length > 0;
}

/**
 * A new player joins a game that has not started yet, with the starting resources
 * @returns the new player
 * @throws GameRuleError if the game has started or is full, or the name is taken
 */
export function joinGame(game: Game, name: string, race: Race): Player {
    if (game.status !== GameStatus.WAIT) throw new GameRuleError("This game has already started");
    if (game.players.length >= game.config.PLAYERS_MAX) throw new GameRuleError("This game is full");
    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH) {
        throw new GameRuleError(`A name has 1 to ${MAX_NAME_LENGTH.toString()} characters`);
    }
    if (game.players.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
        throw new GameRuleError("This name is already taken");
    }
    // TODO(race1): the Dangren tables
    if (race !== Race.RACE0) throw new GameRuleError("The Dangren cannot be played yet");
    const player = addPlayer(game, trimmed, race);
    logger.info("game %d: %s joins as player %d", game.id, player.name, player.id);
    return player;
}

/**
 * Take a free island as the start island, with a finished townhall on (x, y) and one
 * inhabitant (`StartThere(island, x, y)`). The game starts once every player has settled.
 * @throws GameRuleError if the island is taken (`ISLE_HAS_OWNER`), the player already has
 * one (`ALREADY_SETTLED`) or the townhall cannot stand there
 */
export function settle(game: Game, playerId: number, islandId: number, x: number, y: number) {
    const player = requirePlayer(game, playerId);
    const island = requireIsland(game, islandId);
    if (game.status !== GameStatus.WAIT) throw new GameRuleError("This game has already started");
    if (isSettled(game, player)) throw new GameRuleError("You already have an island");
    if (island.ownerId !== null || island.fleets.length > 0)
        throw new GameRuleError("This island already has an owner");
    const reason = checkBuildingPlacement(game, player, island, BuildingType.TOWNHALL, x, y);
    if (reason) throw new GameRuleError(reason);

    attachIslandToPlayer(game, player.id, island.id);
    placeFinishedBuilding(game, island, BuildingType.TOWNHALL, x, y);
    logger.info("game %d: player %d settles on island %d", game.id, player.id, island.id);
    startIfReady(game);
}

/**
 * Start the game once it has all its players and each of them has an island (inferred:
 * the game starts with `_plMax` players)
 */
export function startIfReady(game: Game) {
    if (game.status !== GameStatus.WAIT || game.players.length < game.config.PLAYERS_MAX) return;
    if (!game.players.every((p) => isSettled(game, p))) return;
    setStatus(game, GameStatus.PLAY);
}

/**
 * @returns the player, who must be the game's creator, of a game not started yet
 * @throws GameRuleError otherwise
 */
function requireCreatorBeforeStart(game: Game, playerId: number): Player {
    const player = requirePlayer(game, playerId);
    if (game.status !== GameStatus.WAIT) throw new GameRuleError("This game has already started");
    if (player.id !== CREATOR_ID) throw new GameRuleError("Only the creator of the game may do this");
    return player;
}

/**
 * The creator starts the game before it is full, with the players it has
 * @throws GameRuleError if the game has started, the player is not its creator, it has fewer than 2 players or one
 * of them has no island yet
 */
export function startEarly(game: Game, playerId: number) {
    requireCreatorBeforeStart(game, playerId);
    if (game.players.length < 2) throw new GameRuleError("A game needs 2 players at least");
    if (!game.players.every((p) => isSettled(game, p))) {
        throw new GameRuleError("Every player must choose a start island first");
    }
    logger.info("game %d: started early with %d players", game.id, game.players.length);
    setStatus(game, GameStatus.PLAY);
}

/**
 * The creator cancels the game before it starts: it ends without having been played
 * @throws GameRuleError if the game has started or the player is not its creator
 */
export function cancelGame(game: Game, playerId: number) {
    requireCreatorBeforeStart(game, playerId);
    logger.info("game %d: cancelled", game.id);
    setStatus(game, GameStatus.END);
}

/**
 * A player leaves a game before it starts, as if they had never joined: their start island is free again. The
 * creator cancels the game instead.
 * @throws GameRuleError if the game has started, or the player is its creator
 */
export function leaveGame(game: Game, playerId: number) {
    const player = requirePlayer(game, playerId);
    if (game.status !== GameStatus.WAIT) throw new GameRuleError("This game has already started");
    if (player.id === CREATOR_ID) throw new GameRuleError("The creator of the game cancels it instead");
    for (const island of ownedIslands(game, player.id)) {
        // Before the start, a start island holds its townhall and nothing else
        island.ownerId = null;
        island.population = 0;
        island.placedBuildings = [];
        island.yard = [];
    }
    game.players = game.players.filter((p) => p.id !== player.id);
    logger.info("game %d: player %d leaves", game.id, player.id);
}

/**
 * The player leaves the game (`Giveup`). Their islands and units stay where they are,
 * but nothing grows or is built there any more (inferred).
 * @throws GameRuleError if the game is not running or the player already left
 */
export function giveUp(game: Game, playerId: number) {
    const player = requirePlayer(game, playerId);
    if (game.status !== GameStatus.PLAY) throw new GameRuleError("The game is not running");
    if (player.status !== PlayerStatus.ALIVE) throw new GameRuleError("You are no longer in the game");
    player.status = PlayerStatus.ABANDON;
    addGameEvent(game, { tick: game.currentTime, kind: GameEventKind.GIVE_UP, playerId: player.id });
    logger.info("game %d: player %d gives up", game.id, player.id);
    checkGameEnd(game);
}

/**
 * End the game now, whoever is still alive: an admin stops it. A running game ends as if played to its end, with
 * the ranking of its players as they are; a game not started yet ends without having been played, as cancelled.
 * Not an order: no player may give it.
 * @throws GameRuleError if the game has already ended
 */
export function endGame(game: Game) {
    if (game.status === GameStatus.END) throw new GameRuleError("This game has already ended");
    logger.info("game %d: stopped at tick %d", game.id, game.currentTime);
    if (game.status === GameStatus.INSTALL) setStatus(game, GameStatus.WAIT);
    setStatus(game, GameStatus.END);
}

/**
 * A living player with no island and no unit is dead (inferred), as is one whose townhall fell (`killPlayer`, called by
 * the fight). End the game if that leaves at most one player.
 */
export function updatePlayerStatuses(game: Game) {
    for (const player of game.players) {
        if (player.status !== PlayerStatus.ALIVE || hasPresence(game, player)) continue;
        killPlayer(game, player);
    }
    checkGameEnd(game);
}

/**
 * End a running game of several players once at most one of them is alive (inferred: `GameEnded`)
 */
export function checkGameEnd(game: Game) {
    if (game.status !== GameStatus.PLAY || game.players.length < 2) return;
    if (game.players.filter((p) => p.status === PlayerStatus.ALIVE).length > 1) return;
    setStatus(game, GameStatus.END);
}

/**
 * @returns the players from first to last (inferred): the living first, then by frags,
 * then by power
 */
export function ranking(players: readonly PlayerInfo[]): PlayerInfo[] {
    const alive = (p: PlayerInfo) => (p.status === PlayerStatus.ALIVE ? 1 : 0);
    return [...players].sort((a, b) => alive(b) - alive(a) || b.frags - a.frags || b.power - a.power);
}
