import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetTouch, hintPosition, LONG_PRESS_MS, TOUCH_HINT_MS, touchHintPosition, useHint } from "../src/hint.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { renderWithGame } from "./renderWithGame.tsx";

describe("hintPosition", () => {
    const size = { width: 100, height: 40 };

    it("puts the hint below right of the mouse in the top left quarter", () => {
        expect(hintPosition({ x: 50, y: 60 }, size)).toEqual({ x: 60, y: 70 });
    });

    it("puts it on the other side of the mouse in the right and bottom halves", () => {
        expect(hintPosition({ x: 600, y: 400 }, size)).toEqual({ x: 490, y: 350 });
    });

    it("keeps it inside the stage", () => {
        expect(hintPosition({ x: 390, y: 5 }, { width: 500, height: 40 })).toEqual({ x: 300, y: 15 });
        expect(hintPosition({ x: 420, y: 5 }, { width: 500, height: 40 })).toEqual({ x: 0, y: 15 });
    });
});

function Hinted({ force = false }: { force?: boolean }) {
    const hint = useHint("Some help", { force });
    return (
        <button aria-label="target" {...hint}>
            ?
        </button>
    );
}

function VanishingButton({ onClick }: { onClick: () => void }) {
    const hint = useHint("Going away");
    return (
        <button {...hint} onClick={onClick}>
            Hide me
        </button>
    );
}

function Vanishing() {
    const [shown, setShown] = useState(true);
    return shown ? (
        <VanishingButton
            onClick={() => {
                setShown(false);
            }}
        />
    ) : null;
}

describe("useHint", () => {
    it("shows the hint while the mouse is over the element", async () => {
        renderWithGame(<Hinted />);
        expect(screen.queryByRole("tooltip")).toBeNull();
        await userEvent.hover(screen.getByRole("button", { name: "target" }));
        expect(screen.getByRole("tooltip")).toHaveTextContent("Some help");
        await userEvent.unhover(screen.getByRole("button", { name: "target" }));
        expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("leaves the help out while the in-game help is off, unless forced", async () => {
        const settings = { ...DEFAULT_SETTINGS, inGameHelp: false };
        const { unmount } = renderWithGame(<Hinted />, { settings });
        await userEvent.hover(screen.getByRole("button", { name: "target" }));
        expect(screen.queryByRole("tooltip")).toBeNull();
        unmount();
        renderWithGame(<Hinted force />, { settings });
        await userEvent.hover(screen.getByRole("button", { name: "target" }));
        expect(screen.getByRole("tooltip")).toHaveTextContent("Some help");
    });

    it("goes away with its element", async () => {
        renderWithGame(<Vanishing />);
        await userEvent.click(screen.getByRole("button", { name: "Hide me" }));
        expect(screen.queryByRole("tooltip")).toBeNull();
    });
});

describe("useHint, when elements move under the mouse", () => {
    function Two() {
        const first = useHint("First");
        const second = useHint("Second");
        return (
            <>
                <button {...first}>one</button>
                <button {...second}>two</button>
            </>
        );
    }

    it("gives the hint to the element the mouse moves on, even without entering it", async () => {
        renderWithGame(<Two />);
        await userEvent.hover(screen.getByRole("button", { name: "one" }));
        expect(screen.getByRole("tooltip")).toHaveTextContent("First");
        fireEvent.mouseMove(screen.getByRole("button", { name: "two" }));
        expect(screen.getByRole("tooltip")).toHaveTextContent("Second");
    });
});

describe("useHint on a touch screen", () => {
    afterEach(() => {
        forgetTouch();
        vi.useRealTimers();
    });

    const target = () => screen.getByRole("button", { name: "target" });
    const finger = (x: number, y: number) => ({ touches: [{ clientX: x, clientY: y }] });

    it("shows the hint when a finger is held, and puts it away after a while", () => {
        vi.useFakeTimers();
        renderWithGame(<Hinted />);
        fireEvent.touchStart(target(), finger(100, 200));
        expect(screen.queryByRole("tooltip")).toBeNull();
        act(() => {
            vi.advanceTimersByTime(LONG_PRESS_MS + 10);
        });
        expect(screen.getByRole("tooltip")).toHaveTextContent("Some help");
        fireEvent.touchEnd(target());
        act(() => {
            vi.advanceTimersByTime(TOUCH_HINT_MS + 10);
        });
        expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("does not show it for a tap, nor for a finger that moves, and ignores the mouse events a tap makes up", () => {
        vi.useFakeTimers();
        renderWithGame(<Hinted />);
        fireEvent.touchStart(target(), finger(100, 200));
        fireEvent.touchEnd(target());
        fireEvent.mouseEnter(target());
        fireEvent.mouseMove(target());
        act(() => {
            vi.advanceTimersByTime(LONG_PRESS_MS + 10);
        });
        expect(screen.queryByRole("tooltip")).toBeNull();

        fireEvent.touchStart(target(), finger(100, 200));
        fireEvent.touchMove(target(), finger(100, 240));
        act(() => {
            vi.advanceTimersByTime(LONG_PRESS_MS + 10);
        });
        expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("goes away when another touch starts", () => {
        vi.useFakeTimers();
        renderWithGame(<Hinted />);
        fireEvent.touchStart(target(), finger(100, 200));
        act(() => {
            vi.advanceTimersByTime(LONG_PRESS_MS + 10);
        });
        fireEvent.touchEnd(target());
        fireEvent.touchStart(document.body, finger(10, 10));
        expect(screen.queryByRole("tooltip")).toBeNull();
    });
});

describe("touchHintPosition", () => {
    const size = { width: 100, height: 40 };

    it("centres the hint above the finger", () => {
        expect(touchHintPosition({ x: 200, y: 300 }, size)).toEqual({ x: 150, y: 232 });
    });

    it("goes under the finger where there is no room above, and stays in the stage", () => {
        expect(touchHintPosition({ x: 5, y: 20 }, size)).toEqual({ x: 0, y: 48 });
        expect(touchHintPosition({ x: 5, y: 300 }, size, { width: 375, height: 800 }, true).x).toBe(137.5);
        expect(touchHintPosition({ x: 795, y: 300 }, size, { width: 800, height: 500 }).x).toBe(700);
    });
});
