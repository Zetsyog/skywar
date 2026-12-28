import { type CSSProperties, useEffect, useState } from "react";
import { frameScale, viewportClass, type ViewportClass } from "@skywar/common";

export interface FrameViewport {
    viewport: ViewportClass;
    /** By how much the frame is scaled: below 1 on a tablet only */
    scale: number;
    /** The width of the window without its scroll bar */
    width: number;
}

function measure(): FrameViewport {
    // The width without the scroll bar, which the page can use
    const width = document.documentElement.clientWidth;
    return { viewport: viewportClass(width), scale: frameScale(width), width };
}

/** The class of the window and the scale of the frame, measured again when the window is resized */
export function useViewport(): FrameViewport {
    const [state, setState] = useState(measure);
    useEffect(() => {
        const onResize = () => {
            setState((previous) => {
                const next = measure();
                return next.width === previous.width ? previous : next;
            });
        };
        window.addEventListener("resize", onResize);
        onResize();
        return () => {
            window.removeEventListener("resize", onResize);
        };
    }, []);
    return state;
}

/** The width of the landing's picture */
export const INTRO_WIDTH = 743;

/** The width of the pictures that cannot reflow (the podium), and of the race portraits, at their own size */
const PODIUM_WIDTH = 720;
const SLOTS_WIDTH = 370;
/** What the compact layout leaves on each side of the page and of a box */
const PAGE_MARGIN = 24;
const BOX_MARGIN = 48;

function fit(width: number, picture: number, margin: number): number {
    return Math.min(1, (width - margin) / picture);
}

/**
 * The class and the style of the frame `div`: a tablet zooms it, a phone gets the compact layout, and the zooms
 * (`--podium-zoom`, `--slots-zoom`) of the pictures it cannot reflow, so that they fit the width
 */
export function frameProps(base: string, { viewport, scale, width }: FrameViewport) {
    if (viewport === "tablet") return { className: base, style: { zoom: scale } };
    if (viewport === "desktop") return { className: base };
    const style = {
        "--podium-zoom": fit(width, PODIUM_WIDTH, PAGE_MARGIN),
        "--slots-zoom": fit(width, SLOTS_WIDTH, BOX_MARGIN),
    } as CSSProperties;
    return { className: `${base} compact`, style };
}
