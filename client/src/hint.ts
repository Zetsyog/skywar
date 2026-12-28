import {
    createContext,
    useContext,
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    type MouseEvent,
    type ReactNode,
    type TouchEvent,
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
    /** Asked for by a finger held on the element: it shows above the finger and stays a while after it lifts */
    touch?: boolean;
}

/** Where a pointer is, in the window's pixels: a mouse event or a touch */
export interface ClientPoint {
    clientX: number;
    clientY: number;
}

/** The hint layer, as the elements with a hint see it */
export interface HintControl {
    show: (request: HintRequest, event: ClientPoint) => void;
    /** The mouse moved over the element of `request`: it takes the hint if another element had it */
    move: (request: HintRequest, event: ClientPoint) => void;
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

/**
 * @returns where to put a hint of this size for a finger at `finger`, in stage pixels: above it, centred on it, as a
 * finger covers what is under it; below it when there is no room above
 */
export function touchHintPosition(finger: Point, size: Size, stage: Size = STAGE, centered = false): Point {
    const reach = 28;
    const above = finger.y - reach - size.height;
    const y = above >= 0 ? above : finger.y + reach;
    // On a narrow window the box is as wide as the window nearly, so it sits in its middle, not pushed to an edge
    const x = centered ? (stage.width - size.width) / 2 : finger.x - size.width / 2;
    return {
        x: Math.max(0, Math.min(x, stage.width - size.width)),
        y: Math.max(0, Math.min(y, stage.height - size.height)),
    };
}

/** How long a finger holds an element before its hint shows, how far it may move meanwhile, how long the hint stays */
export const LONG_PRESS_MS = 600;
export const LONG_PRESS_SLOP = 10;
export const TOUCH_HINT_MS = 4000;
/** The mouse events a touch makes up (enter, move, press) come this soon after it: they are not a mouse */
const EMULATED_MOUSE_MS = 1000;

let lastTouchAt = Number.NEGATIVE_INFINITY;

/** Forget the last touch, for the tests */
export function forgetTouch(): void {
    lastTouchAt = Number.NEGATIVE_INFINITY;
}

function emulated(): boolean {
    // A screen with no hover has no mouse: what it sends is made up by a touch, or by a layout that moved under a finger
    if (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(hover: none)").matches
    ) {
        return true;
    }
    return Date.now() - lastTouchAt < EMULATED_MOUSE_MS;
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
    /** A finger held on the element shows the hint: a touch screen has no hover */
    onTouchStart: (event: TouchEvent) => void;
    onTouchMove: (event: TouchEvent) => void;
    onTouchEnd: (event: TouchEvent) => void;
    onTouchCancel: () => void;
    /** The menu of a long press would hide the hint */
    onContextMenu: (event: MouseEvent) => void;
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
    const press = useRef<{ timer: number; x: number; y: number } | null>(null);
    const shownByTouch = useRef(false);
    const hideTimer = useRef<number>(0);
    const cancelPress = () => {
        if (press.current) window.clearTimeout(press.current.timer);
        press.current = null;
    };
    useEffect(
        () => () => {
            cancelPress();
            window.clearTimeout(hideTimer.current);
        },
        [],
    );
    return {
        onMouseEnter: (event) => {
            if (!emulated()) control?.show({ owner, render, widthPx }, event);
        },
        onMouseMove: (event) => {
            if (!emulated()) control?.move({ owner, render, widthPx }, event);
        },
        onMouseLeave: () => {
            if (!emulated()) control?.hide(owner);
        },
        onTouchStart: (event) => {
            lastTouchAt = Date.now();
            cancelPress();
            window.clearTimeout(hideTimer.current);
            shownByTouch.current = false;
            const touch = event.touches[0];
            if (!touch || event.touches.length > 1) return;
            const point = { clientX: touch.clientX, clientY: touch.clientY };
            press.current = {
                x: point.clientX,
                y: point.clientY,
                timer: window.setTimeout(() => {
                    press.current = null;
                    shownByTouch.current = true;
                    control?.show({ owner, render, widthPx, touch: true }, point);
                }, LONG_PRESS_MS),
            };
        },
        onTouchMove: (event) => {
            const touch = event.touches[0];
            if (press.current && touch) {
                if (Math.hypot(touch.clientX - press.current.x, touch.clientY - press.current.y) > LONG_PRESS_SLOP) {
                    cancelPress();
                }
            }
        },
        onTouchEnd: (event) => {
            lastTouchAt = Date.now();
            cancelPress();
            if (!shownByTouch.current) return;
            // The press was a long one: it is not a tap, and the hint stays a while
            if (event.cancelable) event.preventDefault();
            hideTimer.current = window.setTimeout(() => {
                control?.hide(owner);
            }, TOUCH_HINT_MS);
        },
        onTouchCancel: () => {
            cancelPress();
            if (shownByTouch.current) control?.hide(owner);
        },
        onContextMenu: (event) => {
            if (emulated()) event.preventDefault();
        },
    };
}
