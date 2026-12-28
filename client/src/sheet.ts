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
