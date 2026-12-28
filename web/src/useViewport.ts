import { useEffect, useState } from "react";
import { frameScale, viewportClass, type ViewportClass } from "@skywar/common";

export interface FrameViewport {
    viewport: ViewportClass;
    /** By how much the frame is scaled: below 1 on a tablet only */
    scale: number;
}

function measure(): FrameViewport {
    // The width without the scroll bar, which the page can use
    const width = document.documentElement.clientWidth;
    return { viewport: viewportClass(width), scale: frameScale(width) };
}

/** The class of the window and the scale of the frame, measured again when the window is resized */
export function useViewport(): FrameViewport {
    const [state, setState] = useState(measure);
    useEffect(() => {
        const onResize = () => {
            setState((previous) => {
                const next = measure();
                return next.viewport === previous.viewport && next.scale === previous.scale ? previous : next;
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

/** The class and the style of the frame `div`: a tablet zooms it, a phone gets the compact layout */
export function frameProps(base: string, { viewport, scale }: FrameViewport) {
    return {
        className: viewport === "phone" ? `${base} compact` : base,
        style: viewport === "tablet" ? { zoom: scale } : undefined,
    };
}
