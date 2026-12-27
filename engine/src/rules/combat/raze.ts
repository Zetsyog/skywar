/**
 * Losing an island. `Isle.raz` and `Isle.isNeutralized` are not in the archive: what they
 * do is inferred from the fight resolver and the Archimortar (docs/ROADMAP.md, Combat).
 */
import { BuildingType, IslandNewsKind } from "@skywar/common";
import { addNews } from "../../island.ts";
import { getLogger } from "../../log.ts";
import type { Game, Island } from "../../state.ts";
import { addRuin } from "../buildings.ts";

const logger = getLogger("raze");

/** @returns whether the building holds the island: losing it razes the island (Resolver.buildingDestroyed) */
export function isTownhall(type: BuildingType): boolean {
    return type === BuildingType.TOWNHALL || type === BuildingType.TEMPLE;
}

/**
 * @returns whether an owned island can no longer stand (inferred): it has no townhall,
 * finished or not, and nobody lives there
 */
export function isNeutralized(island: Island): boolean {
    return island.population <= 0 && !island.placedBuildings.some((b) => isTownhall(b.type));
}

/**
 * The owner loses the island (inferred `Isle.raz`): every building becomes a ruin, the yard
 * and the inhabitants are gone. Units stationed there stay, as they belong to their players.
 */
export function razeIsland(game: Game, island: Island, byPlayerId: number) {
    const ownerId = island.ownerId;
    if (ownerId === null) return;
    for (const building of island.placedBuildings) addRuin(island, building);
    island.placedBuildings = [];
    island.yard = [];
    island.population = 0;
    island.lastPopulationGainTick = game.currentTime;
    island.ownerId = null;
    addNews(island, { tick: game.currentTime, kind: IslandNewsKind.DEFEAT, playerId: byPlayerId, ownerId });
    logger.debug("island %d: razed by player %d", island.id, byPlayerId);
}
