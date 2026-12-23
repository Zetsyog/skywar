import { useApplication } from "@pixi/react";
import type { Viewport as PixiViewport } from "pixi-viewport";
import { useEffect, useRef, type ReactNode } from "react";

export interface ViewportProps {
    width: number;
    height: number;
    worldWidth: number;
    worldHeight: number;
    children?: ReactNode;
}

/**
 * Pannable / zoomable container (pixi-viewport) sharing the app ticker and events.
 */
export default function Viewport(props: ViewportProps) {
    const { app, isInitialised } = useApplication();
    // <Application> initialises asynchronously, and it can render its children
    // before the renderer exists (when it re-renders during init). The context
    // changes once init is done, so this renders again then.
    if (!isInitialised || !app.renderer) return null;
    return <ReadyViewport {...props} />;
}

function ReadyViewport({ width, height, worldWidth, worldHeight, children }: ViewportProps) {
    const { app } = useApplication();
    const ref = useRef<PixiViewport>(null);

    useEffect(() => {
        const viewport = ref.current;
        if (!viewport) return;
        viewport
            .drag()
            .pinch()
            .wheel()
            .clampZoom({ minScale: 1, maxScale: 2 })
            .clamp({ direction: "all", underflow: "center" });
        return () => viewport.plugins.removeAll();
    }, []);

    useEffect(() => {
        ref.current?.resize(width, height, worldWidth, worldHeight);
    }, [width, height, worldWidth, worldHeight]);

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
