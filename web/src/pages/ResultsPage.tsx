import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import type { ResultPlayer } from "@skywar/common";
import { api } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { LoadFailure } from "../components/LoadFailure.tsx";
import { RankIcon } from "../components/RankIcon.tsx";
import { formatDateTime } from "../i18n.ts";
import { useApi } from "../useApi.ts";

/** `/results/:gid`: the end of a game, its podium and every player's statistics; only its players open it */
export function ResultsPage() {
    const { gid = "" } = useParams();
    const { t } = useTranslation("web");
    const results = useApi(gid, () => api.results(gid));
    if (results.state === "loading") return <p className="loading">{t("common.loading")}</p>;
    if (results.state === "failed") return <LoadFailure error={results.error} />;
    const { createdAt, endedAt, running, players } = results.data.attributes;

    return (
        <>
            {!running && <Podium players={players} />}
            <Box title={t("results.title", { id: gid })}>
                <p>
                    {t("results.started", { date: formatDateTime(createdAt) })}
                    {endedAt && <> {t("results.ended", { date: formatDateTime(endedAt) })}</>}
                </p>
                {running && (
                    <p>
                        {t("results.goesOn")} <a href="/play/">{t("home.back")}</a>
                    </p>
                )}
                <table className="games">
                    <thead>
                        <tr>
                            <th scope="col">{t("history.rank")}</th>
                            <th scope="col">{t("results.player")}</th>
                            <th scope="col">{t("history.race")}</th>
                            <th scope="col">{t("results.frags")}</th>
                            <th scope="col">{t("results.power")}</th>
                            <th scope="col">{t("results.islands")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {players.map((player) => (
                            <tr key={player.accountId}>
                                <td>
                                    <RankIcon rank={player.rank} result={player.result} />
                                </td>
                                <td>
                                    <Link to={`/players/${player.accountId}`}>{player.displayName}</Link>
                                </td>
                                <td>{t(`races.${player.race}`)}</td>
                                <td>{player.stats?.frags ?? "-"}</td>
                                <td>{player.stats?.power ?? "-"}</td>
                                <td>{player.stats?.islands ?? "-"}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Box>
        </>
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
