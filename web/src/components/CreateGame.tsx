import { useState } from "react";
import { useTranslation } from "react-i18next";
import { GAME_PLAYERS_MAX, GAME_PLAYERS_MIN, type GameSettings, type GameSpeed, MAP_SIZES } from "@skywar/common";

/** The settings the form starts with: the original's games of 5 players, at its speed */
const DEFAULT_SETTINGS: GameSettings = { players: 5, map: "medium", speed: "normal" };

const PLAYER_COUNTS = Array.from({ length: GAME_PLAYERS_MAX - GAME_PLAYERS_MIN + 1 }, (_, i) => GAME_PLAYERS_MIN + i);

/** The form of a new game: its players, the size of its map, and its speed among those the server offers */
export function CreateGame({
    speeds,
    disabled,
    onCreate,
}: {
    speeds: readonly GameSpeed[];
    disabled: boolean;
    onCreate: (settings: GameSettings) => void;
}) {
    const { t } = useTranslation("web");
    const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
    return (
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
                {speeds.map((speed) => (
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
    );
}
