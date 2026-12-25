/**
 * The players' colours: archive/client/jeu/src/Cs.hx COLOR_DANGREN, which Cs.initColors puts in place of COLORS
 * for both races before the game starts
 */
export const PLAYER_COLORS: readonly number[] = [
    0xdceeff, 0xaf88ff, 0xff72f1, 0xff6b60, 0xfc9504, 0xffea3c, 0x2de346, 0x33e8fd,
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

/**
 * Flash's `Col.setColor(mc, color)` (mt.bumdum.Lib): each channel of the clip keeps its value and gains
 * `color - 255`, clamped to 0–255.
 * @returns the colour `base` takes under that tint
 */
export function tintColor(base: number, color: number): number {
    let result = 0;
    for (const shift of [16, 8, 0]) {
        const channel = ((base >> shift) & 0xff) + ((color >> shift) & 0xff) - 255;
        result |= Math.min(255, Math.max(0, channel)) << shift;
    }
    return result;
}
