import { mapDistance, type GameInfo, type IslandInfo } from "@skywar/common";
import type { Settings } from "./settings.ts";

/** Islands closer than this get a quick link (archive/client/jeu/src/inter/Isle.hx attachLinks) */
export const LINK_DISTANCE = 400;
/** Links closer than this are drawn as near */
export const LINK_NEAR_DISTANCE = 300;

/** A quick link from the island shown to an island nearby */
export interface IslandLink {
    island: IslandInfo;
    distance: number;
    /** Direction of the island on the map, in radians */
    angle: number;
}

/**
 * @returns the quick links of an island, as the settings allow
 * (archive/client/jeu/src/inter/Isle.hx attachLinks)
 */
export function islandLinks(game: GameInfo, islandId: number, settings: Settings): IslandLink[] {
    if (!settings.fastLinks) return [];
    const { islands, playerId } = game.attributes;
    const from = islands.find((i) => Number(i.id) === islandId);
    if (!from) return [];
    return islands
        .filter((island) => island !== from)
        .filter((island) => !settings.fastLinksOwnOnly || island.attributes.owner?.id === playerId)
        .map((island) => ({
            island,
            distance: mapDistance(from.attributes, island.attributes),
            angle: Math.atan2(island.attributes.y - from.attributes.y, island.attributes.x - from.attributes.x),
        }))
        .filter((link) => link.distance < LINK_DISTANCE);
}

/**
 * @returns where a ray from the centre of a halfWidth × halfHeight box leaves it, relative to the centre
 * (`Trick.squarize`)
 */
export function edgePoint(angle: number, halfWidth: number, halfHeight: number): { x: number; y: number } {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const scale = Math.min(
        Math.abs(cos) < 1e-9 ? Infinity : halfWidth / Math.abs(cos),
        Math.abs(sin) < 1e-9 ? Infinity : halfHeight / Math.abs(sin),
    );
    return { x: cos * scale, y: sin * scale };
}

/** @returns the first island the player owns, if any */
export function firstOwnIslandId(game: GameInfo): number | undefined {
    const { islands, playerId } = game.attributes;
    const own = islands.find((i) => playerId !== null && i.attributes.owner?.id === playerId);
    return own ? Number(own.id) : undefined;
}
