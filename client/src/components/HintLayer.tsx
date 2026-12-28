import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getFrameScale } from "../frameFit.ts";
import {
    HintContext,
    hintPosition,
    touchHintPosition,
    type ClientPoint,
    type HintControl,
    type HintRequest,
} from "../hint.ts";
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
    const touching = useRef(false);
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
        const point = {
            x: (mouse.current.clientX - stage.left) / scale,
            y: (mouse.current.clientY - stage.top) / scale,
        };
        const size = { width: element.offsetWidth, height: element.offsetHeight };
        // The stage is the frame's 800x500, or the whole window on a phone
        const room = { width: stage.width / scale, height: stage.height / scale };
        const phone = document.documentElement.classList.contains("phone");
        const { x, y } = touching.current
            ? touchHintPosition(point, size, room, phone)
            : hintPosition(point, size, room);
        element.style.left = `${x.toString()}px`;
        element.style.top = `${y.toString()}px`;
    }, []);

    const control = useMemo<HintControl>(() => {
        const track = (event: ClientPoint) => {
            mouse.current = { clientX: event.clientX, clientY: event.clientY };
        };
        return {
            show: (next, event) => {
                track(event);
                touching.current = next.touch === true;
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

    // A touch elsewhere puts away a hint that a finger asked for
    useEffect(() => {
        const away = () => {
            setRequest((current) => (current?.touch ? null : current));
        };
        document.addEventListener("touchstart", away, { passive: true });
        return () => {
            document.removeEventListener("touchstart", away);
        };
    }, []);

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
