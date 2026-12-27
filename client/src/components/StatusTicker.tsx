import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGame } from "../gameContext.ts";
import { gamePhase, isFreeIsland } from "../phase.ts";

/** How fast the text scrolls, in pixels a second: Inter.hx updateScrollText moves it 3 px a frame */
const SCROLL_PX_PER_S = 120;
/** The width the text has to fill, the screen's */
const SCREEN_PX = 800;
/** Rough width of a letter of the scrolling font, to repeat the text enough before it is measured */
const LETTER_PX = 7;

/** @returns the text that scrolls at the top in the player's phase, or null for none */
function useStatusText(): string | null {
    const { gameInfo, currentScreen, islandId } = useGame();
    const { t } = useTranslation("client");
    switch (gamePhase(gameInfo)) {
        case "install": {
            const island = gameInfo.attributes.islands.find((i) => Number(i.id) === islandId);
            const settling = currentScreen === "isle" && island !== undefined && isFreeIsland(island);
            return t(settling ? "status.placeTownhall" : "status.chooseIsland");
        }
        case "wait":
            return t("status.waiting");
        case "end":
            return t("status.gameEnd");
        case "join":
        case "play":
            return null;
    }
}

/**
 * The text that scrolls along the top of the screen and tells where the game is: choose an island, waiting for
 * the players, over (archive/client/jeu/src/Inter.hx initScrollText, launchMode, Map.hx initSettlerMode).
 * Lowercased and repeated with " - ", as the original does, in two copies that loop.
 */
export function StatusTicker() {
    const text = useStatusText();
    const copy = useRef<HTMLSpanElement>(null);
    const [width, setWidth] = useState(0);
    useLayoutEffect(() => {
        setWidth(copy.current?.offsetWidth ?? 0);
    }, [text]);
    if (!text) return null;
    const piece = `${text.toLowerCase()} - `;
    const repeats = Math.max(1, Math.ceil(SCREEN_PX / (piece.length * LETTER_PX)));
    const line = piece.repeat(repeats);
    const style = width > 0 ? { animationDuration: `${(width / SCROLL_PX_PER_S).toString()}s` } : undefined;
    return (
        <div id="status-ticker" role="status" aria-label={text}>
            <div className="status-ticker-track" style={style} aria-hidden>
                <span ref={copy}>{line}</span>
                <span>{line}</span>
            </div>
        </div>
    );
}
