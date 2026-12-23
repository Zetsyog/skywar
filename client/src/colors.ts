/** The players' colours (archive/client/jeu/src/Cs.hx COLORS) */
export const PLAYER_COLORS: readonly number[] = [
    0xe0c339, 0xdf7448, 0x66d588, 0x8cd53b, 0xde6031, 0xc4bba6, 0x8799c0, 0xec76da,
];

/** Nobody's colour: free islands */
export const NEUTRAL_COLOR = 0xffffff;

/**
 * @returns the colour of a player. The original stored one per player; here it is taken from the id.
 */
export function playerColor(playerId: number | null | undefined): number {
    if (playerId === null || playerId === undefined) return NEUTRAL_COLOR;
    return PLAYER_COLORS[playerId % PLAYER_COLORS.length] ?? NEUTRAL_COLOR;
}

/** @returns the colour as CSS, e.g. "#e0c339" */
export function cssColor(color: number): string {
    return `#${color.toString(16).padStart(6, "0")}`;
}
