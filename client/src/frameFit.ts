import { useSyncExternalStore } from "react";
import { fitScale, isPhoneWindow } from "@skywar/common";

/** How the window shows the game: the scaled frame, or on a phone a layout that fills it */
export interface StageSize {
    /** The phone layout is on: the screens fill the window and the panels are drawers */
    phone: boolean;
    portrait: boolean;
    /** The window's size, which the screens fill on a phone */
    width: number;
    height: number;
    /** By how much the frame is scaled down: 1 unless the window is smaller than the frame, never scaled on a phone */
    scale: number;
}

/** The text of the boards is 10px in the original: zoomed to this on a phone, so that it reads */
const PHONE_FONT_PX = 14;
const BOARD_FONT_PX = 10;
const BOARD_WIDTH = 243;

/**
 * @returns by how much a phone zooms its boards (the island's, a fleet's, the settings): 1.4 for a text of 14px, less
 * where the board would not fit the width of the window (upright: all of it but 8px; sideways: half of it)
 */
export function boardZoom(width: number, portrait: boolean): number {
    const room = portrait ? width - 8 : width / 2;
    return Math.min(PHONE_FONT_PX / BOARD_FONT_PX, room / BOARD_WIDTH);
}

/** The size of the original's screen, in the frame */
export const FRAME_STAGE: StageSize = { phone: false, portrait: false, width: 800, height: 500, scale: 1 };

let current: StageSize = FRAME_STAGE;
const listeners = new Set<() => void>();

function measure(): StageSize {
    const width = document.documentElement.clientWidth;
    // As the width: the layout viewport. window.innerHeight is the zoomed-out one while the page is wider than the window
    const height = document.documentElement.clientHeight;
    const touch = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    if (isPhoneWindow(width, height, touch)) {
        return { phone: true, portrait: height > width, width, height, scale: 1 };
    }
    return { ...FRAME_STAGE, scale: fitScale(width, height) };
}

/** @returns by how much the frame is scaled down now: 1 unless the window is smaller than the frame */
export function getFrameScale(): number {
    return current.scale;
}

/** @returns how the window shows the game now */
export function getStageSize(): StageSize {
    return current;
}

/** Measure the window and tell the stylesheet (`--frame-scale`, and the `phone` classes of the page) */
export function fitFrame(): void {
    const next = measure();
    const root = document.documentElement;
    root.style.setProperty("--frame-scale", next.scale.toString());
    root.classList.toggle("phone", next.phone);
    root.classList.toggle("portrait", next.phone && next.portrait);
    root.style.setProperty("--board-zoom", boardZoom(next.width, next.portrait).toString());
    root.style.setProperty("--stage-width", `${next.width.toString()}px`);
    root.style.setProperty("--stage-height", `${next.height.toString()}px`);
    const same =
        next.phone === current.phone &&
        next.portrait === current.portrait &&
        next.scale === current.scale &&
        (!next.phone || (next.width === current.width && next.height === current.height));
    if (same) return;
    current = next.phone ? next : { ...next, width: FRAME_STAGE.width, height: FRAME_STAGE.height };
    listeners.forEach((listener) => {
        listener();
    });
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/**
 * The size of the screens: the original's 800x500 in the frame (which is scaled as a whole when the window is smaller,
 * see main.css #app-container), the whole window on a phone
 */
export function useStageSize(): StageSize {
    return useSyncExternalStore(subscribe, getStageSize);
}

/**
 * Scale the 990x650 frame down to the window, on a tablet or a small window: the frame is a picture with the game
 * laid out on it in pixels, so it scales as a whole (main.css: #app-container). On a phone the frame is dropped and
 * the screens fill the window. Measured again when the window is resized or turned.
 */
export function startFrameFit(): void {
    fitFrame();
    window.addEventListener("resize", fitFrame);
    window.addEventListener("orientationchange", fitFrame);
}
