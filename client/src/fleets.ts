import type { GameInfo, TravelInfo } from "@skywar/common";

/** A fleet on the map: the units of one player on an island, or a fleet in flight */
export type FleetSelection =
    { kind: "island"; islandId: number; ownerId: number } | { kind: "travel"; travelId: number };

/** @returns how far along its leg a travel is, from 0 to 1, at `nowMs` */
export function travelProgress(game: GameInfo, travel: TravelInfo, nowMs: number): number {
    const { startTime, tickDuration } = game.attributes;
    const nowTick = (nowMs - startTime) / (tickDuration * 1000);
    const length = travel.move.end - travel.move.start;
    if (length <= 0) return 1;
    return Math.min(1, Math.max(0, (nowTick - travel.move.start) / length));
}

/** @returns where a travel is on the map at `nowMs`, between the islands of its leg */
export function travelPosition(game: GameInfo, travel: TravelInfo, nowMs: number): { x: number; y: number } | null {
    const { islands } = game.attributes;
    const start = islands.find((i) => Number(i.id) === travel.startId);
    const dest = islands.find((i) => Number(i.id) === travel.destId);
    if (!start || !dest) return null;
    const progress = travelProgress(game, travel, nowMs);
    return {
        x: start.attributes.x + (dest.attributes.x - start.attributes.x) * progress,
        y: start.attributes.y + (dest.attributes.y - start.attributes.y) * progress,
    };
}

/**
 * @returns the player's fleets, stationed and in flight, from left to right
 * (archive/client/jeu/src/inter/Map.hx selectNextFleet)
 */
export function playerFleets(game: GameInfo, nowMs: number): FleetSelection[] {
    const { islands, travels, playerId } = game.attributes;
    const fleets: { selection: FleetSelection; x: number }[] = [];
    for (const island of islands) {
        const own = island.attributes.fleets.find((f) => f.ownerId === playerId);
        if (own && own.units.length > 0) {
            fleets.push({
                selection: { kind: "island", islandId: Number(island.id), ownerId: own.ownerId },
                x: island.attributes.x,
            });
        }
    }
    for (const travel of travels) {
        if (travel.ownerId !== playerId) continue;
        const position = travelPosition(game, travel, nowMs);
        if (position) fleets.push({ selection: { kind: "travel", travelId: travel.id }, x: position.x });
    }
    return fleets.sort((a, b) => a.x - b.x).map((f) => f.selection);
}

function sameFleet(a: FleetSelection, b: FleetSelection): boolean {
    if (a.kind === "island") return b.kind === "island" && a.islandId === b.islandId && a.ownerId === b.ownerId;
    return b.kind === "travel" && a.travelId === b.travelId;
}

/**
 * @returns the fleet `step` places after `current` in `fleets`, wrapping around; the first one when
 * `current` is not in the list
 */
export function cycleFleet(
    fleets: readonly FleetSelection[],
    current: FleetSelection | null,
    step: number,
): FleetSelection | null {
    if (fleets.length === 0) return null;
    const index = current === null ? -1 : fleets.findIndex((f) => sameFleet(f, current));
    if (index < 0) return fleets[0] ?? null;
    const next = (((index + step) % fleets.length) + fleets.length) % fleets.length;
    return fleets[next] ?? null;
}
