import { useTranslation } from "react-i18next";
import type { OpenGameInfo, Race } from "@skywar/common";
import { formatAge, formatDateTime } from "../i18n.ts";

/** The games waiting for their players, each with its settings and its join button */
export function OpenGames({
    games,
    race,
    disabled,
    onJoin,
}: {
    games: OpenGameInfo[];
    race: Race;
    disabled: boolean;
    onJoin: (gameId: string) => void;
}) {
    const { t } = useTranslation("web");
    return (
        <table className="games open-games">
            <thead>
                <tr>
                    <th scope="col">{t("games.players")}</th>
                    <th scope="col">{t("games.settings")}</th>
                    <th scope="col">{t("games.speed")}</th>
                    <th scope="col">{t("games.age")}</th>
                    <th scope="col">
                        <span className="visually-hidden">{t("games.join")}</span>
                    </th>
                </tr>
            </thead>
            <tbody>
                {games.map((game) => {
                    const { players, playersMax, islands, tickSeconds, createdAt } = game.attributes;
                    return (
                        <tr key={game.id}>
                            <td>
                                <strong>{t("games.playersCount", { count: players.length, max: playersMax })}</strong>{" "}
                                {players.map((p) => p.name).join(", ")}
                            </td>
                            <td>{t("games.islands", { count: islands })}</td>
                            <td>{t("games.tick", { count: tickSeconds })}</td>
                            <td title={formatDateTime(createdAt)}>{formatAge(createdAt)}</td>
                            <td>
                                <button
                                    type="button"
                                    className="action-button action-confirm"
                                    disabled={disabled}
                                    title={t("games.joinAs", { race: t(`races.${race}`) })}
                                    onClick={() => {
                                        onJoin(game.id);
                                    }}
                                >
                                    {t("games.join")}
                                </button>
                            </td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    );
}
