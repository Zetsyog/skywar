import { constructionName, type BuildingType, type PlayerInfo, type ShipType } from "@skywar/common";

/** @returns the name of a player, or `fallback` when there is none */
export function playerName(players: readonly PlayerInfo[], id: number | null, fallback = "nobody"): string {
    return players.find((p) => p.id === id)?.name ?? fallback;
}

/** "2 Apicopter, 1 Drakkar", or "none" */
export function countTypes(types: readonly (BuildingType | ShipType)[]): string {
    if (types.length === 0) return "none";
    const counts = new Map<BuildingType | ShipType, number>();
    for (const type of types) counts.set(type, (counts.get(type) ?? 0) + 1);
    return [...counts].map(([type, n]) => `${n.toString()} ${constructionName(type)}`).join(", ");
}
