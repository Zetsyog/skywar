import { useReducer } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { type AdminGameInfo, PageQuerySchema } from "@skywar/common";
import { useAdminAction } from "../../adminAction.ts";
import { adminApi } from "../../api.ts";
import { formatDateTime } from "../../i18n.ts";
import { useApi } from "../../useApi.ts";
import { Box } from "../Box.tsx";
import { LoadFailure } from "../LoadFailure.tsx";
import { Pager } from "../Pager.tsx";

/** The admin page's games, saved or hosted, the newest first: stop, restore or delete one */
export function GamesTab() {
    const [params] = useSearchParams();
    const { t } = useTranslation("web");
    const page = PageQuerySchema.parse(params.get("page"));
    const [version, reload] = useReducer((v: number) => v + 1, 0);
    const games = useApi(`${page.toString()}/${version.toString()}`, () => adminApi.games(page));
    const action = useAdminAction(reload);

    function actions(game: AdminGameInfo) {
        const { id } = game;
        const { status, hosted } = game.attributes;
        return (
            <span className="admin-actions">
                {hosted && status !== "ended" && (
                    <button
                        type="button"
                        className="link-button"
                        disabled={action.busy}
                        onClick={() =>
                            void action.run(() => adminApi.stopGame(id), t("admin.games.confirmStop", { id }))
                        }
                    >
                        {t("admin.games.stop")}
                    </button>
                )}
                {status !== "ended" && (
                    <button
                        type="button"
                        className="link-button"
                        disabled={action.busy}
                        onClick={() =>
                            void action.run(() => adminApi.restoreGame(id), t("admin.games.confirmRestore", { id }))
                        }
                    >
                        {t("admin.games.restore")}
                    </button>
                )}
                <button
                    type="button"
                    className="link-button"
                    disabled={action.busy}
                    onClick={() =>
                        void action.run(() => adminApi.deleteGame(id), t("admin.games.confirmDelete", { id }))
                    }
                >
                    {t("admin.games.delete")}
                </button>
            </span>
        );
    }

    return (
        <Box title={t("admin.tabs.games")}>
            {action.message && (
                <p
                    className={action.message.error ? "message error" : "message"}
                    role={action.message.error ? "alert" : "status"}
                >
                    {action.message.text}
                </p>
            )}
            {games.state === "loading" && <p>{t("common.loading")}</p>}
            {games.state === "failed" && <LoadFailure error={games.error} />}
            {games.state === "done" && games.data.rows.length === 0 && <p>{t("admin.games.none")}</p>}
            {games.state === "done" && games.data.rows.length > 0 && (
                <>
                    <table className="games admin-table">
                        <thead>
                            <tr>
                                <th scope="col">{t("admin.games.id")}</th>
                                <th scope="col">{t("admin.games.status")}</th>
                                <th scope="col">{t("admin.games.players")}</th>
                                <th scope="col">{t("admin.games.tick")}</th>
                                <th scope="col">{t("admin.games.saved")}</th>
                                <th scope="col">
                                    <span className="visually-hidden">{t("admin.tabs.games")}</span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {games.data.rows.map((game) => (
                                <tr key={game.id}>
                                    <td>
                                        {game.id}
                                        {game.attributes.devGame && (
                                            <span className="row-detail"> {t("admin.games.dev")}</span>
                                        )}
                                    </td>
                                    <td>
                                        {t(`admin.games.statuses.${game.attributes.status}`)}
                                        <span className="row-detail">
                                            {" "}
                                            {game.attributes.hosted
                                                ? t("admin.games.hosted")
                                                : t("admin.games.notHosted")}
                                        </span>
                                    </td>
                                    <td>
                                        {game.attributes.players.map((p, i) => (
                                            <span key={p.accountId}>
                                                {i > 0 && ", "}
                                                <Link to={`?tab=accounts&account=${p.accountId}`}>{p.displayName}</Link>
                                            </span>
                                        ))}
                                    </td>
                                    <td>{game.attributes.tick}</td>
                                    <td>{game.attributes.savedAt && formatDateTime(game.attributes.savedAt)}</td>
                                    <td>{actions(game)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <Pager meta={games.data.meta} />
                </>
            )}
        </Box>
    );
}
