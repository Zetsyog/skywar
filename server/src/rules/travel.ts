/**
 * Fleets travelling between islands: sending, cancelling, changing the orders and
 * arriving. The server side of travels is not in the archive (`db.Travel`): what it
 * did is inferred from the client (archive/client/jeu/src/inter/pan/Fleet.hx,
 * inter/Map.hx), the protocol and the fight resolver.
 */
import {
    arrivalSpeed,
    BuildingType,
    FleetAttribute,
    fleetRange,
    fleetSpeed,
    mapDistance,
    travelDuration,
    type FleetMember,
    type TravelOptions,
} from "@skywar/common";
import { getIsland, getPlayer, newTravelId } from "../game.ts";
import { addUnits, hasBuilding, removeUnits } from "../island.ts";
import { getLogger } from "../logger.ts";
import type { Game, GameConfig, Island, Player, Travel, Unit } from "../state.ts";
import { GameRuleError } from "./errors.ts";
import { unitStats } from "./units.ts";

const logger = getLogger("travel");

/**
 * @returns the ticks it takes to fly one distance unit at speed 1: a cycle times
 * TRAVEL_TIME_RATIO (the original's `TICK × TRAVEL_TIME_RATIO`)
 */
export function travelTicksPerUnit(config: GameConfig): number {
    return config.TIME_UNITS_PER_CYCLE * config.TIME_FACTOR * config.TRAVEL_TIME_RATIO;
}

/** @returns the units as the fleet rules see them, with their owner's technologies */
function fleetMembers(owner: Player, units: readonly Unit[], attributes: readonly FleetAttribute[]): FleetMember[] {
    return units.map((unit) => ({ type: unit.type, status: unit.status, ...unitStats(owner, unit, attributes) }));
}

/**
 * @returns how long these units take to fly from one island to another, in ticks
 */
export function travelTime(
    game: Game,
    owner: Player,
    units: readonly Unit[],
    attributes: readonly FleetAttribute[],
    from: Island,
    to: Island,
): number {
    const speed = fleetSpeed(fleetMembers(owner, units, attributes), owner.technologies);
    const toOwnWatchTower = to.ownerId === owner.id && hasBuilding(to, BuildingType.WATCH_TOWER);
    return travelDuration(mapDistance(from, to), arrivalSpeed(speed, toOwnWatchTower), travelTicksPerUnit(game.config));
}

function requireIsland(game: Game, id: number): Island {
    const island = getIsland(game, id);
    if (!island) throw new GameRuleError("Island not found");
    return island;
}

function requirePlayer(game: Game, id: number): Player {
    const player = getPlayer(game, id);
    if (!player) throw new GameRuleError("Player not found");
    return player;
}

/**
 * @returns the travel, if it is the player's
 * @throws GameRuleError otherwise (`TRAVEL_NOT_FOUND`)
 */
function ownTravel(game: Game, playerId: number, travelId: number): Travel {
    const travel = game.travels.find((t) => t.id === travelId);
    if (travel?.ownerId !== playerId) throw new GameRuleError("Travel not found");
    return travel;
}

/**
 * Check that the player may send these units from this island (`StartTravel` errors
 * UNIT_NOT_FOUND, UNIT_IS_TRAVELING, UNIT_NOT_THERE, NO_UNIT_SELECTED).
 * @throws GameRuleError if one is not there
 */
export function checkStationedUnits(game: Game, playerId: number, island: Island, unitIds: readonly number[]) {
    if (unitIds.length === 0) throw new GameRuleError("Select at least one unit");
    if (new Set(unitIds).size !== unitIds.length) throw new GameRuleError("A unit is selected twice");
    const own = new Set(island.fleets.find((f) => f.ownerId === playerId)?.units.map((u) => u.id));
    for (const id of unitIds) {
        if (own.has(id)) continue;
        if (game.travels.some((t) => t.ownerId === playerId && t.units.some((u) => u.id === id))) {
            throw new GameRuleError(`Unit ${id.toString()} is travelling`);
        }
        throw new GameRuleError(`Unit ${id.toString()} is not one of your units on this island`);
    }
}

/**
 * Send units of a player from an island to another (`StartTravel`). The fleet flies
 * at the speed of its slowest unit and as far as its shortest range.
 * @returns the new travel
 * @throws GameRuleError if the order is refused
 */
export function startTravel(
    game: Game,
    playerId: number,
    islandId: number,
    unitIds: readonly number[],
    destId: number,
    options: TravelOptions,
): Travel {
    const player = requirePlayer(game, playerId);
    const island = requireIsland(game, islandId);
    const dest = requireIsland(game, destId);
    checkStationedUnits(game, player.id, island, unitIds);
    if (dest.id === island.id) throw new GameRuleError("The fleet is already on this island");

    // TODO(phase-7): FleetAttribute.LAUNCHED for Hoplites and Goliaths leaving an island with a Golem launcher
    const attributes: FleetAttribute[] = [];
    const selected = new Set(unitIds);
    const units = island.fleets
        .flatMap((f) => (f.ownerId === player.id ? f.units : []))
        .filter((u) => selected.has(u.id));
    const range = fleetRange(fleetMembers(player, units, attributes), player.technologies);
    const distance = mapDistance(island, dest);
    if (distance > range) {
        // Lang.hx FLEET_RANGE_TOO_SHORT
        throw new GameRuleError(
            `Your fleet cannot reach this island (range ${range.toString()}, distance ${Math.round(distance).toString()})`,
        );
    }

    const duration = travelTime(game, player, units, attributes, island, dest);
    removeUnits(island, unitIds);
    const travel: Travel = {
        id: newTravelId(game),
        ownerId: player.id,
        units,
        originId: island.id,
        startId: island.id,
        destId: dest.id,
        startTick: game.currentTime,
        endTick: game.currentTime + duration,
        isReturning: false,
        options: copyOptions(options),
        attributes,
    };
    game.travels.push(travel);
    logger.debug("travel %d: %d unit(s) from island %d to %d", travel.id, units.length, island.id, dest.id);
    return travel;
}

function copyOptions(options: TravelOptions): TravelOptions {
    return { ...options, priorities: [...options.priorities] };
}

/**
 * Change what a travelling fleet does when it arrives (`ModifyTravel`)
 * @throws GameRuleError if it is not the player's
 */
export function modifyTravel(game: Game, playerId: number, travelId: number, options: TravelOptions) {
    ownTravel(game, playerId, travelId).options = copyOptions(options);
}

/**
 * Turn a fleet back towards its origin where it is now: the new leg runs from the
 * destination to the origin, set so that the fleet's position on the map does not
 * jump (inferred). Launched units lose the Golem launcher bonus, which is one way.
 */
function turnBackInFlight(game: Game, travel: Travel) {
    const duration = travel.endTick - travel.startTick;
    const elapsed = Math.min(duration, Math.max(0, game.currentTime - travel.startTick));
    travel.startId = travel.destId;
    travel.destId = travel.originId;
    travel.startTick = game.currentTime - (duration - elapsed);
    travel.endTick = game.currentTime + elapsed;
    travel.isReturning = true;
    travel.attributes = travel.attributes.filter((a) => a !== FleetAttribute.LAUNCHED);
}

/**
 * Call a fleet back (`CancelTravel`).
 * @throws GameRuleError if it is already on its way back (`TRAVEL_CANCEL_ERROR_RETURN`) or if the
 * player no longer owns its origin (`TRAVEL_CANCEL_ERROR_ORIGIN`)
 */
export function cancelTravel(game: Game, playerId: number, travelId: number) {
    const travel = ownTravel(game, playerId, travelId);
    if (travel.isReturning) throw new GameRuleError("This fleet is already on its way back");
    if (getIsland(game, travel.originId)?.ownerId !== playerId) {
        throw new GameRuleError("You no longer own the island this fleet left from");
    }
    turnBackInFlight(game, travel);
    logger.debug("travel %d: cancelled, back at tick %d", travel.id, travel.endTick);
}

/**
 * @returns whether someone other than the player holds the island: an owner, or units
 */
export function isOccupied(island: Island, playerId: number): boolean {
    return (
        (island.ownerId !== null && island.ownerId !== playerId) || island.fleets.some((f) => f.ownerId !== playerId)
    );
}

/**
 * The fight of a fleet arriving on an occupied island.
 * TODO(phase-3): port archive/web/src/fight/Resolver.hx. Until then no fleet wins.
 * @returns whether the attacker won
 */
function resolveFight(_game: Game, _travel: Travel, _island: Island): boolean {
    return false;
}

function station(game: Game, travel: Travel, island: Island) {
    addUnits(island, travel.ownerId, travel.units);
    game.travels = game.travels.filter((t) => t !== travel);
    logger.debug("travel %d: %d unit(s) stationed on island %d", travel.id, travel.units.length, island.id);
}

/**
 * A fleet reaches its destination:
 * - on its owner's island, it joins the fleet there;
 * - on an occupied island, it fights. If it does not win, it goes back to its origin while
 *   the owner still holds it, and otherwise stays there, so it does not fly back and forth.
 *   A continuous attack (not oneShot) should fight again every cycle: until Phase 3 there is
 *   no fight to win, so both kinds go back;
 * - on a free island, it stays there.
 */
function arrive(game: Game, travel: Travel) {
    const island = getIsland(game, travel.destId);
    if (!island)
        throw new Error(
            `travel ${travel.id.toString()} goes to island ${travel.destId.toString()}, which does not exist`,
        );
    if (island.ownerId === travel.ownerId || !isOccupied(island, travel.ownerId)) {
        station(game, travel, island);
        return;
    }
    const won = resolveFight(game, travel, island);
    const canGoBack = !travel.isReturning && getIsland(game, travel.originId)?.ownerId === travel.ownerId;
    if (won || !canGoBack) {
        station(game, travel, island);
        return;
    }
    const owner = getPlayer(game, travel.ownerId);
    const origin = getIsland(game, travel.originId);
    if (!owner || !origin) throw new Error(`travel ${travel.id.toString()} lost its owner or origin`);
    travel.attributes = travel.attributes.filter((a) => a !== FleetAttribute.LAUNCHED);
    travel.startId = island.id;
    travel.destId = origin.id;
    travel.startTick = game.currentTime;
    travel.endTick = game.currentTime + travelTime(game, owner, travel.units, travel.attributes, island, origin);
    travel.isReturning = true;
    logger.debug("travel %d: island %d is occupied, going back", travel.id, island.id);
}

/**
 * One tick of travels: every fleet whose leg ends now arrives
 */
export function updateTravels(game: Game) {
    for (const travel of game.travels.filter((t) => t.endTick <= game.currentTime)) {
        arrive(game, travel);
    }
}
