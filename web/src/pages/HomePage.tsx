import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, type CurrentGame, GAME_SPEEDS, type GameSpeed, Race } from "@skywar/common";
import { useAccount } from "../account.ts";
import { api, playUrl } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { CreateGame } from "../components/CreateGame.tsx";
import { LoadFailure } from "../components/LoadFailure.tsx";
import { OpenGames } from "../components/OpenGames.tsx";
import { RaceSlots } from "../components/RaceSlots.tsx";
import { errorText } from "../errors.ts";
import { useApi } from "../useApi.ts";

/**
 * The home page of a player logged in: back to the game they are in; otherwise the game browser: the race, then the
 * games waiting for their players to join and the form of a new one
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

/** The speeds offered until the server tells its own: all but ultra fast, which only a server not in production has */
const SPEEDS_UNTIL_KNOWN = GAME_SPEEDS.filter((speed) => speed !== "ultrafast");

/**
 * The game browser, one frame: the race first, then the games waiting for their players, to join with it, and the
 * form of a new game, created with it
 */
function GameBrowser() {
    const { refresh } = useAccount();
    const { t } = useTranslation("web");
    const [race, setRace] = useState<Race>(Race.RACE0);
    const [reload, setReload] = useState(0);
    const open = useApi(`games/${reload.toString()}`, () => api.openGames());
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    // Kept through a refresh, so the form does not change while the list loads again
    const [speeds, setSpeeds] = useState<readonly GameSpeed[]>(SPEEDS_UNTIL_KNOWN);
    if (open.state === "done" && open.data.meta.speeds.join() !== speeds.join()) setSpeeds(open.data.meta.speeds);
    const [settleMinutes, setSettleMinutes] = useState(0);
    if (open.state === "done" && open.data.meta.settleMinutes !== settleMinutes)
        setSettleMinutes(open.data.meta.settleMinutes);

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
        <section className="game-browser" aria-label={t("games.title")}>
            <h2 className="game-browser-title">{t("home.chooseRace")}</h2>
            <RaceSlots race={race} onRace={setRace} />
            <div className="box-body">
                {settleMinutes > 0 && <p>{t("games.settleLimit", { count: settleMinutes })}</p>}
                <div className="game-browser-head">
                    <h3>{t("games.title")}</h3>
                    <button
                        type="button"
                        disabled={busy || open.state === "loading"}
                        onClick={() => {
                            setError(null);
                            setReload((n) => n + 1);
                        }}
                    >
                        {t("games.refresh")}
                    </button>
                </div>
                {open.state === "loading" && <p>{t("common.loading")}</p>}
                {open.state === "failed" && <LoadFailure error={open.error} />}
                {open.state === "done" && open.data.games.length === 0 && <p>{t("games.none")}</p>}
                {open.state === "done" && open.data.games.length > 0 && (
                    <OpenGames
                        games={open.data.games}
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
                <div className="game-browser-create">
                    <h3>{t("games.create.title")}</h3>
                    <CreateGame
                        speeds={speeds}
                        disabled={busy}
                        onCreate={(settings) => void enter(() => api.createGame({ ...settings, race }))}
                    />
                </div>
            </div>
            <div className="box-foot" />
        </section>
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
