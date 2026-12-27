import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Race } from "@skywar/common";

/** The races of the picker, left to right as `jeu_noselect.png` draws them, and whether each can be played */
const CHOICES = [
    { race: Race.RACE0, playable: true },
    // TODO(race1): playable once the Dangren rules are in
    { race: Race.RACE1, playable: false },
] as const;

/**
 * Start a new game: the original's three portraits (Skatch, Dangren, a random race), the chosen one in colour. The
 * button leads to the game browser, which joins or creates a game with that race.
 */
export function RacePicker() {
    const { t } = useTranslation("web");
    const [race, setRace] = useState<Race>(Race.RACE0);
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
                            setRace(choice);
                        }}
                    >
                        <span className="race-name">{t(`races.${choice}`)}</span>
                    </button>
                ))}
            </div>
            <div className="race-picker-foot">
                <Link to={`/games?race=${race}`} className="action-button action-newgame">
                    {t("home.start")}
                </Link>
            </div>
        </section>
    );
}
