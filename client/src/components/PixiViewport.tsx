import { useApplication } from "@pixi/react";
import type { Viewport } from "pixi-viewport";
import { useEffect, useRef, type ReactNode } from "react";

export interface ViewportProps {
    width: number;
    height: number;
    worldWidth: number;
    worldHeight: number;
    /** World point shown in the middle when the viewport opens */
    initialCenter?: { x: number; y: number };
    children?: ReactNode;
}

/**
 * Pannable / zoomable container (pixi-viewport) sharing the app ticker and events.
 */
export function PixiViewport(props: ViewportProps) {
    const { app, isInitialised } = useApplication();
    // <Application> initialises asynchronously, and it can render its children
    // before the renderer exists (when it re-renders during init). The context
    // changes once init is done, so this renders again then.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- typed as always set, but undefined during init
    if (!isInitialised || !app.renderer) return null;
    return <ReadyViewport {...props} />;
}

function ReadyViewport({ width, height, worldWidth, worldHeight, initialCenter, children }: ViewportProps) {
    const { app } = useApplication();
    const ref = useRef<Viewport>(null);
    const initialCenterRef = useRef(initialCenter);

    useEffect(() => {
        const viewport = ref.current;
        if (!viewport) return;
        viewport
            .drag()
            .pinch()
            .wheel()
            .clampZoom({ minScale: 1, maxScale: 2 })
            .clamp({ direction: "all", underflow: "center" });
        return () => {
            viewport.plugins.removeAll();
        };
    }, []);

    useEffect(() => {
        ref.current?.resize(width, height, worldWidth, worldHeight);
    }, [width, height, worldWidth, worldHeight]);

    // Once, after the first resize: later changes of the centre do not move the player's view
    useEffect(() => {
        const viewport = ref.current;
        const center = initialCenterRef.current;
        if (!viewport || !center) return;
        viewport.moveCenter(center.x, center.y);
    }, []);

    return (
        <viewport
            ref={ref}
            events={app.renderer.events}
            ticker={app.ticker}
            screenWidth={width}
            screenHeight={height}
            worldWidth={worldWidth}
            worldHeight={worldHeight}
        >
            {children}
        </viewport>
    );
}
