import { useCallback, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { getFrameScale } from "../frameFit.ts";
import { HintContext, hintPosition, type HintControl, type HintRequest } from "../hint.ts";
import { useClock } from "../hooks/useClock.ts";

/** A Flash text field wraps its text 2 px inside its width, on each side */
const TEXT_GUTTER = 2;

/**
 * The one hint box of the game, over everything, following the mouse (archive/client/jeu/src/Inter.hx mcHint).
 * Elements ask for it with useHint(). Render it inside #App: positions are relative to its parent.
 */
export function HintLayer({ children }: { children: ReactNode }) {
    const [request, setRequest] = useState<HintRequest | null>(null);
    const box = useRef<HTMLDivElement>(null);
    const mouse = useRef({ clientX: 0, clientY: 0 });
    // Ask for the content again every second, so that live times stay current. The children are the same
    // elements each time, so they do not render again.
    useClock();
    const content = request?.render() ?? null;
    const shown = content !== null && content !== false && content !== "";

    const place = useCallback(() => {
        const element = box.current;
        const stage = element?.parentElement?.getBoundingClientRect();
        if (!element || !stage) return;
        // The window's pixels, while the stage is scaled down to fit it: the hint is placed in the stage's own
        const scale = getFrameScale();
        const { x, y } = hintPosition(
            { x: (mouse.current.clientX - stage.left) / scale, y: (mouse.current.clientY - stage.top) / scale },
            { width: element.offsetWidth, height: element.offsetHeight },
        );
        element.style.left = `${x.toString()}px`;
        element.style.top = `${y.toString()}px`;
    }, []);

    const control = useMemo<HintControl>(() => {
        const track = (event: MouseEvent) => {
            mouse.current = { clientX: event.clientX, clientY: event.clientY };
        };
        return {
            show: (next, event) => {
                track(event);
                setRequest(next);
            },
            move: (next, event) => {
                track(event);
                // An element that came under the mouse without it moving got no mouseenter
                setRequest((current) => (current?.owner === next.owner ? current : next));
                place();
            },
            hide: (owner) => {
                setRequest((current) => (current?.owner === owner ? null : current));
            },
        };
    }, [place]);

    // Measure after each render: the size depends on the content
    useLayoutEffect(place);

    return (
        <HintContext value={control}>
            {children}
            <div
                id="hint"
                ref={box}
                role="tooltip"
                hidden={!shown}
                style={request?.widthPx === undefined ? undefined : { maxWidth: request.widthPx - TEXT_GUTTER * 2 }}
            >
                {shown && content}
            </div>
        </HintContext>
    );
}
