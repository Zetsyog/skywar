import { useTranslation } from "react-i18next";

/** The original's picture of a game's end: the flag planted on a won game, the crashed ships of a lost one */
export function OutcomeArt({ won }: { won: boolean }) {
    const { t } = useTranslation("web");
    return (
        <img
            className="outcome-art"
            src={won ? "/assets/art/win01.jpg" : "/assets/art/loose01.jpg"}
            alt={t(won ? "results.won" : "results.lost")}
            width={400}
            height={167}
        />
    );
}
