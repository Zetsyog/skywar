import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CurrentGame } from "@skywar/common";
import { useAccount } from "../account.ts";
import { api, playUrl } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { RacePicker } from "../components/RacePicker.tsx";
import { errorText } from "../errors.ts";

/** The home page of a player logged in: back to the game they are in, or the start of a new one */
export function HomePage() {
    const { account } = useAccount();
    const { t } = useTranslation("web");
    if (!account) return null;
    const current = account.meta?.currentGame ?? null;
    return (
        <>
            <Box title={t("home.greeting", { name: account.attributes.displayName })}>
                {current ? <CurrentGameBox game={current} /> : <p>{t("home.text")}</p>}
            </Box>
            {!current && <RacePicker />}
        </>
    );
}

/** The game the player is in: back to it, and before it starts, out of it (its creator cancels it) */
function CurrentGameBox({ game }: { game: CurrentGame }) {
    const { refresh } = useAccount();
    const { t } = useTranslation("web");
    const [error, setError] = useState<string | null>(null);
    const id = game.id.toString();

    async function quit() {
        if (game.creator && !window.confirm(t("home.cancelConfirm"))) return;
        setError(null);
        try {
            await (game.creator ? api.cancelGame(id) : api.leaveGame(id));
            refresh();
        } catch (e) {
            setError(errorText(e));
        }
    }

    return (
        <>
            <p>{t(game.status === "playing" ? "home.playing" : "home.waiting", { id: game.id })}</p>
            <p className="actions">
                <a className="action-button action-continue" href={playUrl(game.id)}>
                    {t("home.back")}
                </a>
                {game.status === "waiting" && (
                    <button
                        type="button"
                        className={`action-button ${game.creator ? "action-cancel" : "action-leave"}`}
                        onClick={() => void quit()}
                    >
                        {t(game.creator ? "home.cancel" : "home.leave")}
                    </button>
                )}
            </p>
            {error && (
                <p className="message error" role="alert">
                    {error}
                </p>
            )}
        </>
    );
}
