import { useTranslation } from "react-i18next";
import type { GameResult } from "@skywar/common";

/** The original's small plates of a rank: gold, silver, bronze, and the black of a lost game */
const PLATES = ["or_assaut", "argent_assaut", "bronze_assaut"] as const;

/** A player's rank in a game: its plate and its number, or nothing while the game goes on */
export function RankIcon({ rank, result }: { rank: number | null; result: GameResult | null }) {
    const { t } = useTranslation("web");
    if (rank === null) return <span className="rank">{t("results.running")}</span>;
    const plate = PLATES[rank - 1] ?? "defaite_assaut";
    return (
        <span className="rank">
            <img src={`/assets/${plate}.png`} alt="" width={27} height={15} />
            {t("results.rank", { ordinal: true, count: rank })}
            {result && <span className="row-detail"> {t(`results.result.${result}`)}</span>}
        </span>
    );
}
