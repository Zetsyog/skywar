import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { PageQuerySchema } from "@skywar/common";
import { api } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { LoadFailure } from "../components/LoadFailure.tsx";
import { Pager } from "../components/Pager.tsx";
import { RankIcon } from "../components/RankIcon.tsx";
import { formatDate } from "../i18n.ts";
import { useApi } from "../useApi.ts";

/** `/history?page=`: the player's own games, the last first, each to its results */
export function HistoryPage() {
    const [params] = useSearchParams();
    const { t } = useTranslation("web");
    const page = PageQuerySchema.parse(params.get("page"));
    const history = useApi(page.toString(), () => api.history(page));
    return (
        <Box title={t("history.title")}>
            {history.state === "loading" && <p>{t("common.loading")}</p>}
            {history.state === "failed" && <LoadFailure error={history.error} />}
            {history.state === "done" && history.data.rows.length === 0 && <p>{t("history.none")}</p>}
            {history.state === "done" && history.data.rows.length > 0 && (
                <>
                    <table className="games">
                        <thead>
                            <tr>
                                <th scope="col">{t("history.date")}</th>
                                <th scope="col">{t("history.players")}</th>
                                <th scope="col">{t("history.race")}</th>
                                <th scope="col">{t("history.rank")}</th>
                                <th scope="col">
                                    <span className="visually-hidden">{t("history.results")}</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {history.data.rows.map((game) => (
                                <tr key={game.id}>
                                    <td>{formatDate(game.attributes.joinedAt)}</td>
                                    <td>{game.attributes.players}</td>
                                    <td>{t(`races.${game.attributes.race}`)}</td>
                                    <td>
                                        <RankIcon rank={game.attributes.rank} result={game.attributes.result} />
                                    </td>
                                    <td>
                                        <Link
                                            to={`/results/${game.id}`}
                                            className="histo-button"
                                            title={t("history.results")}
                                            aria-label={t("history.results")}
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <Pager meta={history.data.meta} />
                </>
            )}
        </Box>
    );
}
