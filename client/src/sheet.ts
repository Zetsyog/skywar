import { useSyncExternalStore } from "react";

/** How much of the window a phone's bottom sheet takes: a peek (the title and the counters), half, or all the room */
export type SheetHeight = "peek" | "half" | "full";

const ORDER: readonly SheetHeight[] = ["half", "full", "peek"];

let current: SheetHeight = "half";
const listeners = new Set<() => void>();

/** @returns the height of the bottom sheets */
export function getSheetHeight(): SheetHeight {
    return current;
}

/** Tell the stylesheet (`html[data-sheet]`, which sets `--sheet-height`) and the components */
function set(next: SheetHeight): void {
    current = next;
    document.documentElement.dataset.sheet = next;
    listeners.forEach((listener) => {
        listener();
    });
}

/** What the bars take of an upright phone's window, and the board's own height: as in layout-phone.css */
const TOP_BAR_PX = 28;
const TAB_BAR_PX = 52;
const PEEK_PX = 88;
const BOARD_PX = 498;

/** @returns the tab bar's height, which holds the room for the gesture bar under the buttons on some phones */
function tabBarHeight(): number {
    return document.getElementById("phone-tabs")?.offsetHeight || TAB_BAR_PX;
}

/** @returns the height in pixels of each size of the sheet, in a window this high (layout-phone.css: --sheet-height) */
export function sheetHeights(windowHeight: number): Record<SheetHeight, number> {
    return {
        peek: PEEK_PX,
        half: Math.min(BOARD_PX, windowHeight / 2),
        full: windowHeight - TOP_BAR_PX - tabBarHeight(),
    };
}

/** @returns the size whose height is the closest to `height`: where a dragged sheet comes to rest */
export function snapSheetHeight(height: number, windowHeight: number): SheetHeight {
    const sizes = sheetHeights(windowHeight);
    return ORDER.reduce((best, size) =>
        Math.abs(sizes[size] - height) < Math.abs(sizes[best] - height) ? size : best,
    );
}

/** Take the sheet to a size */
export function setSheetHeight(next: SheetHeight): void {
    set(next);
}

/** The grip's tap: half, then all the room, then a peek, then half again */
export function cycleSheetHeight(): void {
    set(ORDER[(ORDER.indexOf(current) + 1) % ORDER.length] ?? "half");
}

/** Back to half, for the tests and a new game */
export function resetSheetHeight(): void {
    set("half");
}

/** @returns the height of the bottom sheets, and renders again when it changes */
export function useSheetHeight(): SheetHeight {
    return useSyncExternalStore((listener) => {
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    }, getSheetHeight);
}

/** While the grip is dragged: the sheet is `px` high, without easing; null puts it back to its size */
export function dragSheetTo(px: number | null): void {
    const root = document.documentElement;
    if (px === null) {
        root.style.removeProperty("--sheet-height");
        delete root.dataset.sheetDrag;
    } else {
        root.dataset.sheetDrag = "";
        root.style.setProperty("--sheet-height", `${px.toString()}px`);
    }
}
