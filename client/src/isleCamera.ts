import type { StageSize } from "./frameFit.ts";

/** A point or a shift, in pixels */
interface Point {
    x: number;
    y: number;
}

/** The height of the top bar of a phone, as layout-phone.css */
export const PHONE_TOP = 28;

/** On a phone: what the bars take of the window, at the top and the bottom */
export const PHONE_BARS = PHONE_TOP + 52;

/**
 * @returns the pan kept within the limit of the camera: the island's middle stays on the screen, between the bars,
 * so the island can be moved aside to read the board but never lost
 */
export function clampPan(stage: StageSize, pan: Point): Point {
    const limitX = stage.width / 2;
    const limitY = (stage.height - PHONE_BARS) / 2;
    return { x: Math.min(limitX, Math.max(-limitX, pan.x)), y: Math.min(limitY, Math.max(-limitY, pan.y)) };
}
