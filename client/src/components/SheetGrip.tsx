import { useTranslation } from "react-i18next";
import { useStageSize } from "../frameFit.ts";
import { cycleSheetHeight, useSheetHeight } from "../sheet.ts";

/**
 * The grip at the top of a board that is a bottom sheet (a phone held upright): a tap takes the sheet from half the
 * window to all of it, to a peek, and back. Nothing in the frame, on a tablet or on a phone held sideways.
 */
export function SheetGrip() {
    const { t } = useTranslation("client");
    const { phone, portrait } = useStageSize();
    const height = useSheetHeight();
    if (!phone || !portrait) return null;
    return (
        <button
            className="sheet-grip"
            aria-label={t("overlay.sheetSize")}
            data-height={height}
            onClick={cycleSheetHeight}
        >
            <span />
        </button>
    );
}
