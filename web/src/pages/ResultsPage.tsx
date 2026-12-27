import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import type { ResultPlayer } from "@skywar/common";
import { useAccount } from "../account.ts";
import { api, playUrl } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { LoadFailure } from "../components/LoadFailure.tsx";
import { OutcomeArt } from "../components/OutcomeArt.tsx";
import { RankIcon } from "../components/RankIcon.tsx";
import { formatDateTime } from "../i18n.ts";
import { useApi } from "../useApi.ts";

/** `/results/:gid`: the end of a game, its podium and every player's statistics; only its players open it */
export function ResultsPage() {
    const { gid = "" } = useParams();
    const { t } = useTranslation("web");
    const { account } = useAccount();
    const results = useApi(gid, () => api.results(gid));
    if (results.state === "loading") return <p className="loading">{t("common.loading")}</p>;
    if (results.state === "failed") return <LoadFailure error={results.error} />;
    const { createdAt, endedAt, running, players } = results.data.attributes;
    // The viewer's own end of the game, once it has one
    const result = players.find((player) => player.accountId === account?.id)?.result ?? null;

    return (
        <>
            {!running && <Podium players={players} />}
            <Box title={t("results.title", { id: gid })}>
                {result && <OutcomeArt won={result === "won"} />}
                <p>
                    {t("results.started", { date: formatDateTime(createdAt) })}
                    {endedAt && <> {t("results.ended", { date: formatDateTime(endedAt) })}</>}
                </p>
                {running && (
                    <p>
                        {t("results.goesOn")} <a href={playUrl(gid)}>{t("home.back")}</a>
                    </p>
                )}
            </Box>
            <Ranking players={players} />
        </>
    );
}

/**
 * The original's ranking table (class_tableau_*.jpg): its top, the band of the column names, a row per player with the
 * rank's plate in the cartouche at the left and the rest along the slot, its bottom. A table with display: grid rows,
 * whose roles say it is still one.
 */
function Ranking({ players }: { players: ResultPlayer[] }) {
    const { t } = useTranslation("web");
    return (
        <table className="ranking" role="table">
            <thead role="rowgroup">
                <tr className="ranking-head" role="row">
                    <th scope="col" role="columnheader">
                        {t("history.rank")}
                    </th>
                    <th scope="col" role="columnheader">
                        {t("results.player")}
                    </th>
                    <th scope="col" role="columnheader">
                        {t("history.race")}
                    </th>
                    <th scope="col" role="columnheader">
                        {t("results.frags")}
                    </th>
                    <th scope="col" role="columnheader">
                        {t("results.power")}
                    </th>
                    <th scope="col" role="columnheader">
                        {t("results.islands")}
                    </th>
                </tr>
            </thead>
            <tbody role="rowgroup">
                {players.map((player) => (
                    <tr key={player.accountId} className="ranking-row" role="row">
                        <td role="cell">
                            <RankIcon rank={player.rank} result={player.result} />
                        </td>
                        <td role="cell">
                            <Link to={`/players/${player.accountId}`}>{player.displayName}</Link>
                        </td>
                        <td role="cell">{t(`races.${player.race}`)}</td>
                        <td role="cell">{player.stats?.frags ?? "-"}</td>
                        <td role="cell">{player.stats?.power ?? "-"}</td>
                        <td role="cell">{player.stats?.islands ?? "-"}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

/** The original's podium: the names of the first three on their plates */
function Podium({ players }: { players: ResultPlayer[] }) {
    const { t } = useTranslation("web");
    return (
        <ol className="podium" aria-label={t("results.podium")}>
            {players.slice(0, 3).map((player, i) => (
                <li key={player.accountId} className={`podium-${(i + 1).toString()}`}>
                    <Link to={`/players/${player.accountId}`}>{player.displayName}</Link>
                </li>
            ))}
        </ol>
    );
}
