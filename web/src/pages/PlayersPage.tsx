import { useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { MIN_PLAYER_SEARCH, PageQuerySchema } from "@skywar/common";
import { api } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { LoadFailure } from "../components/LoadFailure.tsx";
import { Pager } from "../components/Pager.tsx";
import { formatDate } from "../i18n.ts";
import { useApi } from "../useApi.ts";

/** `/players?q=&page=`: the players found by the start of their name */
export function PlayersPage() {
    const [params, setParams] = useSearchParams();
    const { t } = useTranslation("web");
    const query = params.get("q") ?? "";
    const page = PageQuerySchema.parse(params.get("page"));
    const [text, setText] = useState(query);

    function search(event: SubmitEvent) {
        event.preventDefault();
        setParams({ q: text.trim() });
    }

    return (
        <Box title={t("players.title")}>
            <form className="inline-form" onSubmit={search} role="search">
                <label>
                    {t("players.search")}
                    <input
                        value={text}
                        onChange={(e) => {
                            setText(e.target.value);
                        }}
                        minLength={MIN_PLAYER_SEARCH}
                        maxLength={20}
                        required
                    />
                </label>
                <button type="submit" className="action-button action-confirm">
                    {t("players.submit")}
                </button>
            </form>
            {query.length >= MIN_PLAYER_SEARCH && <Found query={query} page={page} />}
        </Box>
    );
}

function Found({ query, page }: { query: string; page: number }) {
    const { t } = useTranslation("web");
    const found = useApi(`${query}/${page.toString()}`, () => api.searchPlayers(query, page));
    if (found.state === "loading") return <p>{t("common.loading")}</p>;
    if (found.state === "failed") return <LoadFailure error={found.error} />;
    const { rows, meta } = found.data;
    if (rows.length === 0) return <p>{t("players.none", { query })}</p>;
    return (
        <>
            <ul className="rows">
                {rows.map((player) => (
                    <li key={player.id}>
                        <Link to={`/players/${player.id}`}>{player.attributes.displayName}</Link>
                        <span className="row-detail">
                            {t("players.memberSince", { date: formatDate(player.attributes.memberSince) })}
                        </span>
                    </li>
                ))}
            </ul>
            <Pager meta={meta} />
        </>
    );
}
