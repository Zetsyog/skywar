import { useApplication, useTick } from "@pixi/react";
import type { DragEvent, Viewport } from "pixi-viewport";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { asset, useTexture } from "../assets.ts";
import { followStep } from "../camera.ts";

export interface ViewportProps {
    width: number;
    height: number;
    worldWidth: number;
    worldHeight: number;
    /** World point shown in the middle when the viewport opens */
    initialCenter?: { x: number; y: number };
    /** World point the view moves to and keeps in the middle, while it is set; the player cannot drag meanwhile */
    follow?: { x: number; y: number } | null;
    children?: ReactNode;
}

/**
 * Container dragged to pan (pixi-viewport), sharing the app ticker and events. The wheel neither zooms nor scrolls:
 * the original's map moved only by dragging (archive/client/jeu/src/inter/Map.hx, DragnDrop).
 */
/**
 * Keeps the canvas at the size of the stage, which follows the window on a phone (an <Application> reads its size
 * once, when it starts). Rendered inside the <Application>.
 */
export function StageResize({ width, height }: { width: number; height: number }) {
    const { app, isInitialised } = useApplication();
    useEffect(() => {
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- typed as always set, but undefined during init
        if (!isInitialised || !app.renderer) return;
        app.renderer.resize(width, height);
    }, [app, isInitialised, width, height]);
    return null;
}

export function PixiViewport(props: ViewportProps) {
    const { app, isInitialised } = useApplication();
    // <Application> initialises asynchronously, and it can render its children
    // before the renderer exists (when it re-renders during init). The context
    // changes once init is done, so this renders again then.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- typed as always set, but undefined during init
    if (!isInitialised || !app.renderer) return null;
    return <ReadyViewport {...props} />;
}

function ReadyViewport({ width, height, worldWidth, worldHeight, initialCenter, follow, children }: ViewportProps) {
    const { app } = useApplication();
    const ref = useRef<Viewport>(null);
    const initialCenterRef = useRef(initialCenter);
    // Where the drag started, in world coordinates
    const [dragPoint, setDragPoint] = useState<{ x: number; y: number } | null>(null);

    useEffect(() => {
        const viewport = ref.current;
        if (!viewport) return;
        viewport.drag({ wheel: false }).clamp({ direction: "all", underflow: "center" });
        const onDragStart = ({ world }: DragEvent) => {
            setDragPoint({ x: world.x, y: world.y });
        };
        const onDragEnd = () => {
            setDragPoint(null);
        };
        viewport.on("drag-start", onDragStart);
        viewport.on("drag-end", onDragEnd);
        return () => {
            viewport.off("drag-start", onDragStart);
            viewport.off("drag-end", onDragEnd);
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

    const following = Boolean(follow);
    useEffect(() => {
        const viewport = ref.current;
        if (!viewport) return;
        if (following) viewport.plugins.pause("drag");
        else viewport.plugins.resume("drag");
    }, [following]);

    useTick({
        callback: (ticker) => {
            const viewport = ref.current;
            if (!viewport || !follow) return;
            const center = viewport.center;
            const next = followStep(center, follow, { width, height, worldWidth, worldHeight }, ticker.deltaMS);
            if (next.x !== center.x || next.y !== center.y) viewport.moveCenter(next.x, next.y);
        },
        isEnabled: following,
    });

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
            {dragPoint && <DragArrow x={dragPoint.x} y={dragPoint.y} />}
        </viewport>
    );
}

/**
 * The arrows shown where the map was grabbed, blended in overlay; they stay at that point of the map, so they move
 * with the pointer (archive/client/jeu/src/inter/Map.hx startDragMap, mcDragArrow)
 */
function DragArrow({ x, y }: { x: number; y: number }) {
    const texture = useTexture(asset("ui/race0/drag_arrow.png"));
    return <pixiSprite texture={texture} x={x} y={y} anchor={0.5} blendMode="overlay" />;
}
