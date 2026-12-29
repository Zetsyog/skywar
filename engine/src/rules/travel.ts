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
    PlayerStatus,
    travelDuration,
    type FleetMember,
    type TravelOptions,
} from "@skywar/common";
import { getIsland, getPlayer, newTravelId } from "../game.ts";
import { addUnits, hasBuilding, isOccupied, removeUnits } from "../island.ts";
import { getLogger } from "../log.ts";
import type { Game, GameConfig, Island, Player, Travel, Unit } from "../state.ts";
import { resolveFight } from "./combat/resolver.ts";
import { GameRuleError } from "./errors.ts";
import { colonize, isColonist, requireIsland, requirePlayer, stationedUnits } from "./fleet.ts";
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
    const units = stationedUnits(game, player.id, island, unitIds);
    if (dest.id === island.id) throw new GameRuleError("The fleet is already on this island");

    // TODO(race1): FleetAttribute.LAUNCHED for Hoplites and Goliaths leaving an island with a Golem launcher
    const attributes: FleetAttribute[] = [];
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
 * Call a fleet back (`CancelTravel`). It becomes a one-way fleet, so that a continuous attack
 * does not leave again once home (inferred).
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
    travel.options.oneShot = true;
    logger.debug("travel %d: cancelled, back at tick %d", travel.id, travel.endTick);
}

function station(game: Game, travel: Travel, island: Island) {
    addUnits(island, travel.ownerId, travel.units);
    game.travels = game.travels.filter((t) => t !== travel);
    logger.debug("travel %d: %d unit(s) stationed on island %d", travel.id, travel.units.length, island.id);
}

/**
 * Land the fleet's first colonist on the free island it reached (Resolver.doColonization)
 */
function autoColonize(game: Game, travel: Travel, island: Island) {
    if (island.ownerId !== null) return;
    const owner = getPlayer(game, travel.ownerId);
    const colonist = owner && travel.units.find((u) => isColonist(owner, u));
    if (owner && colonist) colonize(game, owner, island, [colonist]);
}

/** Send the fleet back to its origin from the island it reached */
function goBack(game: Game, travel: Travel, island: Island) {
    const owner = getPlayer(game, travel.ownerId);
    const origin = getIsland(game, travel.originId);
    if (!owner || !origin) throw new Error(`travel ${travel.id.toString()} lost its owner or origin`);
    travel.attributes = travel.attributes.filter((a) => a !== FleetAttribute.LAUNCHED);
    travel.startId = island.id;
    travel.destId = origin.id;
    travel.startTick = game.currentTime;
    travel.endTick = game.currentTime + travelTime(game, owner, travel.units, travel.attributes, island, origin);
    travel.isReturning = true;
    logger.debug("travel %d: island %d is still held, going back", travel.id, island.id);
}

/**
 * @returns the island a continuous attack leaves for again, now that the fleet is back home: the one
 * it returns from, while someone else still holds it. None for a one-way fleet, or if its owner gave up.
 */
function nextTarget(game: Game, travel: Travel, home: Island): Island | undefined {
    if (!travel.isReturning || travel.options.oneShot || home.ownerId !== travel.ownerId) return undefined;
    if (getPlayer(game, travel.ownerId)?.status !== PlayerStatus.ALIVE) return undefined;
    const target = getIsland(game, travel.startId);
    return target && isOccupied(target, travel.ownerId) ? target : undefined;
}

/** Send a continuous attack from its origin to its target once more, without landing */
function leaveAgain(game: Game, travel: Travel, home: Island, target: Island) {
    const owner = requirePlayer(game, travel.ownerId);
    travel.startId = home.id;
    travel.destId = target.id;
    travel.startTick = game.currentTime;
    travel.endTick = game.currentTime + travelTime(game, owner, travel.units, travel.attributes, home, target);
    travel.isReturning = false;
    logger.debug("travel %d: island %d is still held, attacking again", travel.id, target.id);
}

/**
 * A fleet reaches its destination:
 * - on its owner's island or a free island, it joins the units there. With auto-colonise,
 *   its first colonist lands on a free island. A continuous attack ("aller retour") back
 *   home leaves again instead, while its target is occupied (archive/com/Lang.hx FLEET_ROUND_DESC);
 * - on an occupied island, it fights (combat/resolver.ts). If the island is free afterwards,
 *   the survivors stay. Otherwise they go back to their origin, whoever holds it. Only a fleet
 *   already back at its origin stays on an island still occupied: it has nowhere else to go.
 *
 * Auto-colonise is for the destination (archive/com/Lang.hx FLEET_AUTO_DROP_DESC), not for the origin on the way back.
 */
function arrive(game: Game, travel: Travel) {
    const island = getIsland(game, travel.destId);
    if (!island) throw new Error(`travel ${travel.id.toString()} goes to an island that does not exist`);
    const autoColonizes = travel.options.autoColonize && !travel.isReturning;
    if (island.ownerId === travel.ownerId || !isOccupied(island, travel.ownerId)) {
        const target = nextTarget(game, travel, island);
        if (target) {
            leaveAgain(game, travel, island, target);
            return;
        }
        station(game, travel, island);
        if (autoColonizes) autoColonize(game, travel, island);
        return;
    }
    const { survivors } = resolveFight(game, travel.ownerId, island, travel.units, {
        priorities: travel.options.priorities,
        autoColonize: autoColonizes,
        attributes: travel.attributes,
    });
    travel.units = survivors;
    if (survivors.length === 0) {
        game.travels = game.travels.filter((t) => t !== travel);
        logger.debug("travel %d: no unit left", travel.id);
        return;
    }
    if (isOccupied(island, travel.ownerId) && !travel.isReturning) {
        goBack(game, travel, island);
        return;
    }
    station(game, travel, island);
}

/**
 * One tick of travels: every fleet whose leg ends now arrives, unless its owner died in a fight just before
 */
export function updateTravels(game: Game) {
    for (const travel of game.travels.filter((t) => t.endTick <= game.currentTime)) {
        if (game.travels.includes(travel)) arrive(game, travel);
    }
}
