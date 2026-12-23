import { Tile, buildingFootprint, getBuildingDef, tileAt, type BuildingType } from "@skywar/common";
import { ownedIslands } from "../game.ts";
import { getBuildingAt, getQueuedBuildingAt, hasOrPlansBuilding } from "../island.ts";
import type { Game, Island, Player } from "../state.ts";

/**
 * Placement rules, checked when the order is queued. Queued buildings
 * reserve their tiles, so these cannot become false later.
 * @returns null when allowed, otherwise the reason it is refused
 */
export function checkBuildingPlacement(
    game: Game,
    player: Player,
    island: Island,
    type: BuildingType,
    x: number,
    y: number,
): string | null {
    const def = getBuildingDef(type);
    if (!def) return `Unknown building type ${type}`;

    const footprint = buildingFootprint(x, y, def.size);

    // Every covered tile must be land
    if (footprint.some((t) => tileAt(island.grid, t.x, t.y) === Tile.EMPTY)) {
        return "Cannot build on void";
    }

    // archive/com/BuildingLogic.hx requiresEtherSource, Datas.hx SLOT_NOT_ETHER, Lang.hx LACK_GEYSER
    const onGeyser = footprint.map((t) => tileAt(island.grid, t.x, t.y) === Tile.ETHER);
    if (def.requiresEtherSource && !onGeyser.every(Boolean)) return "This building must stand on an ether geyser";
    if (!def.requiresEtherSource && onGeyser.some(Boolean)) return "Cannot build on an ether geyser";

    // Nothing built or queued on the covered tiles
    for (const t of footprint) {
        if (getBuildingAt(island, t.x, t.y) !== null) return "There is already a building here";
        if (getQueuedBuildingAt(island, t.x, t.y) !== null) return "A building is already planned here";
    }

    if (def.isUnique && ownedIslands(game, player.id).some((i) => hasOrPlansBuilding(i, type)))
        return "This building is unique and you already have one";

    if (def.isUniquePerIsland && hasOrPlansBuilding(island, type))
        return "This building is unique per island and this island already has one";

    return null;
}
