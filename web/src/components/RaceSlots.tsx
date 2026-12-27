import { useTranslation } from "react-i18next";
import { Race } from "@skywar/common";

/** The races of the picker, left to right as `jeu_noselect.png` draws them, and whether each can be played */
const CHOICES = [
    { race: Race.RACE0, playable: true },
    // TODO(race1): playable once the Dangren rules are in
    { race: Race.RACE1, playable: false },
] as const;

/** The original's three portraits (Skatch, Dangren, a random race), the chosen one in colour */
export function RaceSlots({ race, onRace }: { race: Race; onRace: (race: Race) => void }) {
    const { t } = useTranslation("web");
    return (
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
    );
}
