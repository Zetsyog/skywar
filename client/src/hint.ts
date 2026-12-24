import {
    createContext,
    useContext,
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    type MouseEvent,
    type ReactNode,
} from "react";
import { GameContext } from "./gameContext.ts";

/** What a hint shows: fixed content, or a function called again every second while it shows (a live time) */
export type HintContent = ReactNode | (() => ReactNode);

/** A hint asked for by the element under the mouse */
export interface HintRequest {
    /** Who asked: only they can hide it */
    owner: string;
    /** @returns what to show now, or null for nothing */
    render: () => ReactNode;
    /** Wrap the text at this width, in pixels, instead of the default */
    widthPx?: number;
}

/** The hint layer, as the elements with a hint see it */
export interface HintControl {
    show: (request: HintRequest, event: MouseEvent) => void;
    /** The mouse moved over the element of `request`: it takes the hint if another element had it */
    move: (request: HintRequest, event: MouseEvent) => void;
    hide: (owner: string) => void;
}

export const HintContext = createContext<HintControl | null>(null);

interface Point {
    x: number;
    y: number;
}

interface Size {
    width: number;
    height: number;
}

/** Gap between the mouse and the hint, in pixels (Inter.hx updateHint `ma`) */
const HINT_MARGIN = 10;

/** The size of the game, in pixels */
export const STAGE: Size = { width: 800, height: 500 };

/**
 * @returns where to put a hint of this size for the mouse at `mouse`, both in stage pixels. The hint sits
 * on the side of the mouse away from the closest edges, and stays inside the stage
 * (archive/client/jeu/src/Inter.hx displayHint and updateHint)
 */
export function hintPosition(mouse: Point, size: Size, stage: Size = STAGE): Point {
    const right = mouse.x < stage.width / 2 ? 0 : 1;
    const below = mouse.y < stage.height / 2 ? 0 : 1;
    const x = HINT_MARGIN + mouse.x - (size.width + 2 * HINT_MARGIN) * right;
    const y = HINT_MARGIN + mouse.y - (size.height + 2 * HINT_MARGIN) * below;
    return {
        x: Math.max(0, Math.min(x, stage.width - size.width)),
        y: Math.max(0, Math.min(y, stage.height - size.height)),
    };
}

export interface HintOptions {
    /**
     * Show it even with the in-game help switched off: for what the player cannot learn otherwise, such as a
     * building's description (Inter.hx makeHint `flForceHelp`). Without it, the hint is part of the help.
     */
    force?: boolean;
    widthPx?: number;
}

/** The mouse handlers that show a hint over an element */
export interface HintHandlers {
    onMouseEnter: (event: MouseEvent) => void;
    onMouseMove: (event: MouseEvent) => void;
    onMouseLeave: () => void;
}

/**
 * @returns the handlers to spread on an element to show `content` over it while the mouse is on it
 * (archive/client/jeu/src/Inter.hx makeHint). Null content shows nothing.
 */
export function useHint(content: HintContent, { force = false, widthPx }: HintOptions = {}): HintHandlers {
    const control = useContext(HintContext);
    const inGameHelp = useContext(GameContext)?.settings.inGameHelp ?? true;
    const owner = useId();
    const latest = useRef({ content, enabled: force || inGameHelp });
    useLayoutEffect(() => {
        latest.current = { content, enabled: force || inGameHelp };
    });

    // An element that goes away under the mouse gets no mouseleave
    useEffect(
        () => () => {
            control?.hide(owner);
        },
        [control, owner],
    );

    const render = () => {
        const { content: current, enabled } = latest.current;
        if (!enabled) return null;
        return typeof current === "function" ? current() : current;
    };
    return {
        onMouseEnter: (event) => {
            control?.show({ owner, render, widthPx }, event);
        },
        onMouseMove: (event) => {
            control?.move({ owner, render, widthPx }, event);
        },
        onMouseLeave: () => {
            control?.hide(owner);
        },
    };
}
