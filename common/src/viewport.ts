/** The width of the original's frame, on the website and in the game: what the tablets scale down */
export const FRAME_WIDTH = 990;

/** The height of the game's frame */
export const FRAME_HEIGHT = 650;

/** Below this width, the layout is adapted instead of scaled: the frame's text would be too small to read */
export const PHONE_MAX_WIDTH = 639;

export type ViewportClass = "desktop" | "tablet" | "phone";

/** @returns the class of a viewport that is `width` pixels wide: desktop (the frame fits), tablet (scaled), phone (adapted) */
export function viewportClass(width: number): ViewportClass {
    if (width >= FRAME_WIDTH) return "desktop";
    return width > PHONE_MAX_WIDTH ? "tablet" : "phone";
}

/** @returns by how much a viewport that is `width` pixels wide scales the frame: 1 but on a tablet */
export function frameScale(width: number): number {
    return viewportClass(width) === "tablet" ? width / FRAME_WIDTH : 1;
}

/** @returns by how much a window of this size scales the game's frame down to fit it: 1 when the frame fits */
export function fitScale(width: number, height: number): number {
    return Math.min(1, width / FRAME_WIDTH, height / FRAME_HEIGHT);
}

/** A phone held sideways is shorter than this: the frame would be scaled to a third of its size */
export const PHONE_MAX_HEIGHT = 499;

/**
 * @returns whether the game gets the phone layout instead of the scaled frame: a narrow window, or a short one on a
 * touch screen (a phone in landscape; a short desktop window keeps the frame)
 */
export function isPhoneWindow(width: number, height: number, touch: boolean): boolean {
    return width <= PHONE_MAX_WIDTH || (touch && height <= PHONE_MAX_HEIGHT);
}
