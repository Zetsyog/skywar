import {
    BuildingType,
    buildingFootprint,
    buildingSize,
    GameStatus,
    Tile,
    tileAt,
    type GameInfo,
    type IslandInfo,
} from "@skywar/common";

/**
 * Where the player is in the game's life, as the original client's modes (`_GameMode`): the server's WAIT
 * covers both MODE_INSTALL (the player picks a start island) and MODE_WAIT (settled, waiting for the others).
 * `join` is someone who has not joined yet, which only the dev game shows.
 */
export type GamePhase = "join" | "install" | "wait" | "play" | "end";

export function gamePhase(game: GameInfo): GamePhase {
    const { status, playerId, islands } = game.attributes;
    if (status === GameStatus.END) return "end";
    if (status === GameStatus.PLAY || status === GameStatus.INSTALL) return "play";
    if (playerId === null) return "join";
    return islands.some((i) => i.attributes.owner?.id === playerId) ? "wait" : "install";
}

/** @returns whether a player may take the island as a start island: no owner and no fleet (engine `settle`) */
export function isFreeIsland(island: IslandInfo): boolean {
    return island.attributes.owner === null && island.attributes.fleets.length === 0;
}

/** @returns whether a townhall anchored on the tile stands on land only */
function fitsTownhall(grid: Tile[][], x: number, y: number): boolean {
    return buildingFootprint(x, y, buildingSize(BuildingType.TOWNHALL)).every(
        (t) => tileAt(grid, t.x, t.y) === Tile.DIRT,
    );
}

/**
 * @returns the anchor of a townhall that covers the hovered tile and fits the island grid, the hovered tile first;
 * null when none does (archive/client/jeu/src/Cs.hx getBigPoint). A 2×2 anchored on (x, y) covers x..x+1 and
 * y-1..y.
 */
export function townhallAnchor(grid: Tile[][], x: number, y: number): { x: number; y: number } | null {
    const anchors = [
        { x, y },
        { x: x - 1, y },
        { x, y: y + 1 },
        { x: x - 1, y: y + 1 },
    ];
    return anchors.find((a) => fitsTownhall(grid, a.x, a.y)) ?? null;
}
