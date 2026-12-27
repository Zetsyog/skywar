import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

/** The original's screenshots (`gfx/screens`), each with its thumbnail `<name>-thumb.jpg` */
const SCREENSHOTS = [
    "screenshot01",
    "screenshot02",
    "screenshot03",
    "screenshot04",
    "screenshot05",
    "screenshot06",
    "screenshot07",
    "drakkar",
    "gorgre",
    "hydron",
] as const;

/** The thumbnails of the game, two rows of five; one opens over the page in full, until closed */
export function ScreenshotGrid() {
    const { t } = useTranslation("web");
    const [open, setOpen] = useState<number | null>(null);

    useEffect(() => {
        if (open === null) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpen(null);
        };
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("keydown", onKey);
        };
    }, [open]);

    const shown = open === null ? undefined : SCREENSHOTS[open];
    return (
        <>
            <p className="screens-hint">{t("present.screensHint")}</p>
            <ul className="screens">
                {SCREENSHOTS.map((name, i) => (
                    <li key={name}>
                        <button
                            type="button"
                            onClick={() => {
                                setOpen(i);
                            }}
                        >
                            <img
                                src={`/assets/screens/${name}-thumb.jpg`}
                                alt={t("present.screenshot", { number: i + 1 })}
                                width={100}
                                height={100}
                            />
                        </button>
                    </li>
                ))}
            </ul>
            {open !== null && shown && (
                <div
                    className="lightbox"
                    role="dialog"
                    aria-modal="true"
                    aria-label={t("present.screenshot", { number: open + 1 })}
                    onClick={() => {
                        setOpen(null);
                    }}
                >
                    <img src={`/assets/screens/${shown}.jpg`} alt={t("present.screenshot", { number: open + 1 })} />
                    <button type="button" className="lightbox-close" aria-label={t("common.close")} />
                </div>
            )}
        </>
    );
}
