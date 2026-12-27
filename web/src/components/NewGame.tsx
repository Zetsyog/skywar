import { useState } from "react";
import { useTranslation } from "react-i18next";
import { GAME_PLAYERS_MAX, GAME_PLAYERS_MIN, GAME_SPEEDS, type GameSettings, MAP_SIZES, Race } from "@skywar/common";

/** The races of the picker, left to right as `jeu_noselect.png` draws them, and whether each can be played */
const CHOICES = [
    { race: Race.RACE0, playable: true },
    // TODO(race1): playable once the Dangren rules are in
    { race: Race.RACE1, playable: false },
] as const;

/** The settings the form starts with: the original's games of 5 players */
const DEFAULT_SETTINGS: GameSettings = { players: 5, map: "medium", speed: "normal" };

const PLAYER_COUNTS = Array.from({ length: GAME_PLAYERS_MAX - GAME_PLAYERS_MIN + 1 }, (_, i) => GAME_PLAYERS_MIN + i);

/**
 * Start a new game: the original's three portraits (Skatch, Dangren, a random race), the chosen one in colour, then
 * down the same frame the game's players, map size and speed. The race is the page's: joining an open game takes it
 * too.
 */
export function NewGame({
    race,
    onRace,
    disabled,
    onCreate,
}: {
    race: Race;
    onRace: (race: Race) => void;
    disabled: boolean;
    onCreate: (settings: GameSettings) => void;
}) {
    const { t } = useTranslation("web");
    const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
    return (
        <section className="race-picker" aria-label={t("home.newGame")}>
            <h2 className="race-picker-title">{t("home.newGame")}</h2>
            <div className="race-slots" role="radiogroup" aria-label={t("home.race")}>
                {CHOICES.map(({ race: choice, playable }, i) => (
                    <button
                        key={choice}
                        type="button"
                        role="radio"
                        aria-checked={race === choice}
                        className={`race-slot race-slot-${i.toString()}${race === choice ? " chosen" : ""}`}
                        disabled={!playable}
                        title={playable ? t(`races.${choice}`) : t("home.raceSoon", { race: t(`races.${choice}`) })}
                        onClick={() => {
                            onRace(choice);
                        }}
                    >
                        <span className="race-name">{t(`races.${choice}`)}</span>
                    </button>
                ))}
            </div>
            <form
                className="create-game box-body"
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
            <div className="box-foot" />
        </section>
    );
}
