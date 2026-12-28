import { useRef, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { useStageSize } from "../frameFit.ts";
import {
    cycleSheetHeight,
    dragSheetTo,
    setSheetHeight,
    sheetHeights,
    snapSheetHeight,
    useSheetHeight,
} from "../sheet.ts";

/** How far a finger moves before a press on the grip is a drag and not a tap */
const DRAG_SLOP = 6;

/**
 * The grip at the top of a board that is a bottom sheet (a phone held upright): a drag takes the sheet up or down and
 * it comes to rest at a peek, half the window or all of it; a tap takes it to the next of them. Nothing in the frame,
 * on a tablet or on a phone held sideways.
 */
export function SheetGrip() {
    const { t } = useTranslation("client");
    const { phone, portrait } = useStageSize();
    const height = useSheetHeight();
    const drag = useRef<{ y: number; start: number; moved: boolean } | null>(null);
    if (!phone || !portrait) return null;

    const release = () => {
        dragSheetTo(null);
    };

    const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
        const sheet = event.currentTarget.parentElement;
        if (!sheet) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { y: event.clientY, start: sheet.getBoundingClientRect().height, moved: false };
    };

    const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
        const press = drag.current;
        if (!press) return;
        const delta = press.y - event.clientY;
        if (!press.moved && Math.abs(delta) < DRAG_SLOP) return;
        press.moved = true;
        const sizes = sheetHeights(window.innerHeight);
        const next = Math.max(sizes.peek, Math.min(sizes.full, press.start + delta));
        dragSheetTo(next);
    };

    const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
        const press = drag.current;
        drag.current = null;
        if (!press) return;
        if (press.moved) {
            const current = event.currentTarget.parentElement?.getBoundingClientRect().height ?? press.start;
            release();
            setSheetHeight(snapSheetHeight(current, window.innerHeight));
        } else {
            cycleSheetHeight();
        }
    };

    return (
        <button
            className="sheet-grip"
            aria-label={t("overlay.sheetSize")}
            data-height={height}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
                drag.current = null;
                release();
            }}
            // A keyboard press: the pointer's tap and drag are handled above, and follow with a click of their own
            onClick={(event) => {
                if (event.detail === 0) cycleSheetHeight();
            }}
        >
            <span />
        </button>
    );
}
