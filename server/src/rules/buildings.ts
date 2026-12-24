/**
 * What happens to finished buildings: demolition and ruins.
 */
import { BuildingType, getBuildingDef, Technology, type PlacedBuilding } from "@skywar/common";
import { getIsland, getPlayer, newBuildingId } from "../game.ts";
import { getBuildingAt } from "../island.ts";
import { getLogger } from "../logger.ts";
import { refund } from "../player.ts";
import type { Game, Island } from "../state.ts";
import { GameRuleError } from "./errors.ts";

const logger = getLogger("buildings");

/**
 * Put a finished building on the island at once, outside the yard: the townhall of a new player, or the
 * buildings of a dev game. The caller checks the placement.
 * @returns the building
 */
export function placeFinishedBuilding(game: Game, island: Island, type: BuildingType, x: number, y: number) {
    const def = getBuildingDef(type);
    if (!def) throw new Error(`building type ${type} has no table entry`);
    const building: PlacedBuilding = {
        type: def.type,
        size: def.size,
        x,
        y,
        id: newBuildingId(game),
        life: def.life,
        maxLife: def.life,
        progress: 1,
    };
    island.placedBuildings.push(building);
    return building;
}

/**
 * Leave a ruin where a building stood (`Isle.addRuin`). Called when a building
 * is destroyed by an attack.
 * TODO(phase-3): called by combat and the Archimortar
 */
export function addRuin(island: Island, building: PlacedBuilding) {
    island.ruins.push({ type: building.type, x: building.x, y: building.y });
}

/**
 * Demolish one of your finished buildings (`DestroyBuilding(x, y)`). The
 * townhall cannot be demolished (Datas.hx CANNOT_DESTROY_TOWNHALL). With
 * RECYCLE the full cost is given back. No ruin is left: only attacks leave one.
 * Productions that need the building pause until it is rebuilt.
 * @throws GameRuleError if the order is refused
 */
export function demolishBuilding(game: Game, playerId: number, islandId: number, x: number, y: number) {
    const player = getPlayer(game, playerId);
    if (!player) throw new GameRuleError("Player not found");
    const island = getIsland(game, islandId);
    if (!island) throw new GameRuleError("Island not found");
    if (island.ownerId !== player.id) throw new GameRuleError("You must own the island to do this");

    const building = getBuildingAt(island, x, y);
    if (!building) throw new GameRuleError("There is no building here");
    if (building.type === BuildingType.TOWNHALL) {
        throw new GameRuleError("You cannot demolish your townhall: you would lose the game");
    }
    if (building.progress < 1) throw new GameRuleError("This building is under construction: cancel it in the yard");

    island.placedBuildings = island.placedBuildings.filter((b) => b !== building);
    const def = getBuildingDef(building.type);
    if (def && player.technologies.includes(Technology.RECYCLE)) refund(player, def.cost);
    logger.debug("island %d: %s at (%d, %d) demolished", island.id, building.type, building.x, building.y);
}
