import { fitScale } from "@skywar/common";

let scale = 1;

/** @returns by how much the frame is scaled down now: 1 unless the window is smaller than the frame */
export function getFrameScale(): number {
    return scale;
}

/** Measure the window and tell the stylesheet (`--frame-scale`) */
export function fitFrame(): void {
    scale = fitScale(document.documentElement.clientWidth, window.innerHeight);
    document.documentElement.style.setProperty("--frame-scale", scale.toString());
}

/**
 * Scale the 990x650 frame down to the window, on a tablet or a small window: the frame is a picture with the game
 * laid out on it in pixels, so it scales as a whole (main.css: #app-container). Measured again when the window is
 * resized or turned.
 */
export function startFrameFit(): void {
    fitFrame();
    window.addEventListener("resize", fitFrame);
    window.addEventListener("orientationchange", fitFrame);
}
