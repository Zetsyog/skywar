import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import {
    ApiError,
    GAME_PLAYERS_MAX,
    GAME_PLAYERS_MIN,
    GAME_SPEEDS,
    type GameSettings,
    MAP_SIZES,
    type OpenGameInfo,
    Race,
} from "@skywar/common";
import { useAccount } from "../account.ts";
import { api, playUrl } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { LoadFailure } from "../components/LoadFailure.tsx";
import { errorText } from "../errors.ts";
import { useApi } from "../useApi.ts";

/** @returns the race of `?race=`, chosen on the home page; Skatch otherwise */
function raceOf(raw: string | null): Race {
    return Object.values(Race).find((race) => race === raw) ?? Race.RACE0;
}

/** The settings the form starts with: the original's games of 5 players */
const DEFAULT_SETTINGS: GameSettings = { players: 5, map: "medium", speed: "normal" };

const PLAYER_COUNTS = Array.from({ length: GAME_PLAYERS_MAX - GAME_PLAYERS_MIN + 1 }, (_, i) => GAME_PLAYERS_MIN + i);

/** Go to the game client, which is not one of the site's pages */
function play(gameId: string) {
    window.location.assign(playUrl(gameId));
}

/**
 * `/games?race=`: the game browser. The games waiting for their players, to join with the race chosen on the home
 * page, and the form to create one. An account in a game already is sent back to it instead.
 */
export function GamesPage() {
    const [params] = useSearchParams();
    const { account, refresh } = useAccount();
    const { t } = useTranslation("web");
    const race = raceOf(params.get("race"));
    const [reload, setReload] = useState(0);
    const games = useApi(`games/${reload.toString()}`, () => api.openGames());
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const current = account?.meta?.currentGame ?? null;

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
                {current && (
                    <p className="message">
                        {t("games.inGame", { id: current.id })} <a href={playUrl(current.id)}>{t("home.back")}</a>
                    </p>
                )}
                {games.state === "loading" && <p>{t("common.loading")}</p>}
                {games.state === "failed" && <LoadFailure error={games.error} />}
                {games.state === "done" && games.data.length === 0 && <p>{t("games.none")}</p>}
                {games.state === "done" && games.data.length > 0 && (
                    <OpenGames
                        games={games.data}
                        race={race}
                        disabled={busy || current !== null}
                        onJoin={(id) => void enter(() => api.joinGame(id, race))}
                    />
                )}
                {error && (
                    <p className="message error" role="alert">
                        {error}
                    </p>
                )}
            </Box>
            {!current && (
                <CreateGame
                    disabled={busy}
                    onCreate={(settings) => void enter(() => api.createGame({ ...settings, race }))}
                />
            )}
        </>
    );
}

/** The games waiting for their players, each with its settings and its join button */
function OpenGames({
    games,
    race,
    disabled,
    onJoin,
}: {
    games: OpenGameInfo[];
    race: Race;
    disabled: boolean;
    onJoin: (gameId: string) => void;
}) {
    const { t } = useTranslation("web");
    return (
        <table className="games open-games">
            <thead>
                <tr>
                    <th scope="col">{t("games.players")}</th>
                    <th scope="col">{t("games.settings")}</th>
                    <th scope="col">{t("games.speed")}</th>
                    <th scope="col">
                        <span className="visually-hidden">{t("games.join")}</span>
                    </th>
                </tr>
            </thead>
            <tbody>
                {games.map((game) => {
                    const { players, playersMax, islands, tickSeconds } = game.attributes;
                    return (
                        <tr key={game.id}>
                            <td>
                                <strong>{t("games.playersCount", { count: players.length, max: playersMax })}</strong>{" "}
                                {players.map((p) => p.name).join(", ")}
                            </td>
                            <td>{t("games.islands", { count: islands })}</td>
                            <td>{t("games.tick", { count: tickSeconds })}</td>
                            <td>
                                <button
                                    type="button"
                                    className="action-button action-confirm"
                                    disabled={disabled}
                                    title={t("games.joinAs", { race: t(`races.${race}`) })}
                                    onClick={() => {
                                        onJoin(game.id);
                                    }}
                                >
                                    {t("games.join")}
                                </button>
                            </td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    );
}

/** The form of a new game: its players, the size of its map, its speed */
function CreateGame({ disabled, onCreate }: { disabled: boolean; onCreate: (settings: GameSettings) => void }) {
    const { t } = useTranslation("web");
    const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
    return (
        <Box title={t("games.create.title")}>
            <form
                className="create-game"
                onSubmit={(event) => {
                    event.preventDefault();
                    onCreate(settings);
                }}
            >
                <label>
                    {t("games.create.players")}{" "}
                    <select
                        value={settings.players}
                        onChange={(event) => {
                            setSettings({ ...settings, players: Number(event.target.value) });
                        }}
                    >
                        {PLAYER_COUNTS.map((n) => (
                            <option key={n} value={n}>
                                {n}
                            </option>
                        ))}
                    </select>
                </label>
                <fieldset>
                    <legend>{t("games.create.map")}</legend>
                    {MAP_SIZES.map((map) => (
                        <label key={map}>
                            <input
                                type="radio"
                                name="map"
                                checked={settings.map === map}
                                onChange={() => {
                                    setSettings({ ...settings, map });
                                }}
                            />{" "}
                            {t(`games.maps.${map}`)}
                        </label>
                    ))}
                </fieldset>
                <fieldset>
                    <legend>{t("games.create.speed")}</legend>
                    {GAME_SPEEDS.map((speed) => (
                        <label key={speed}>
                            <input
                                type="radio"
                                name="speed"
                                checked={settings.speed === speed}
                                onChange={() => {
                                    setSettings({ ...settings, speed });
                                }}
                            />{" "}
                            {t(`games.speeds.${speed}`)}
                        </label>
                    ))}
                </fieldset>
                <button type="submit" className="action-button action-newgame" disabled={disabled}>
                    {t("games.create.submit")}
                </button>
            </form>
        </Box>
    );
}
