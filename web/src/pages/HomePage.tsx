import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, type CurrentGame, Race } from "@skywar/common";
import { useAccount } from "../account.ts";
import { api, playUrl } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { LoadFailure } from "../components/LoadFailure.tsx";
import { NewGame } from "../components/NewGame.tsx";
import { OpenGames } from "../components/OpenGames.tsx";
import { errorText } from "../errors.ts";
import { useApi } from "../useApi.ts";

/**
 * The home page of a player logged in: back to the game they are in; otherwise the game browser, the games waiting
 * for their players to join and the start of a new one, both with the race of the portraits
 */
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
            {!current && <GameBrowser />}
        </>
    );
}

/** Go to the game client, which is not one of the site's pages */
function play(gameId: string) {
    window.location.assign(playUrl(gameId));
}

/** The games waiting for their players, and the new game, with the race chosen in the new game's portraits */
function GameBrowser() {
    const { refresh } = useAccount();
    const { t } = useTranslation("web");
    const [race, setRace] = useState<Race>(Race.RACE0);
    const [reload, setReload] = useState(0);
    const games = useApi(`games/${reload.toString()}`, () => api.openGames());
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    /** Join or create, then play: the header learns the game too */
    async function enter(action: () => Promise<{ id: string }>) {
        setError(null);
        setBusy(true);
        try {
            const { id } = await action();
            refresh();
            play(id);
        } catch (e) {
            setError(e instanceof ApiError && e.status === 409 ? t("games.inGameAlready") : errorText(e));
            setReload((n) => n + 1);
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            <Box title={t("games.title")}>
                {games.state === "loading" && <p>{t("common.loading")}</p>}
                {games.state === "failed" && <LoadFailure error={games.error} />}
                {games.state === "done" && games.data.length === 0 && <p>{t("games.none")}</p>}
                {games.state === "done" && games.data.length > 0 && (
                    <OpenGames
                        games={games.data}
                        race={race}
                        disabled={busy}
                        onJoin={(id) => void enter(() => api.joinGame(id, race))}
                    />
                )}
                {error && (
                    <p className="message error" role="alert">
                        {error}
                    </p>
                )}
            </Box>
            <NewGame
                race={race}
                onRace={setRace}
                disabled={busy}
                onCreate={(settings) => void enter(() => api.createGame({ ...settings, race }))}
            />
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
