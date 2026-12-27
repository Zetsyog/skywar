import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useAccount } from "../account.ts";
import { api } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { LoadFailure } from "../components/LoadFailure.tsx";
import { formatDate } from "../i18n.ts";
import { useApi } from "../useApi.ts";

const COUNTS = ["played", "won", "lost", "gaveUp"] as const;

/** The round buttons drawn on the profile's bar, left to right */
const ACTIONS = [
    ["addcontact", "addContact"],
    ["pm", "message"],
    ["invite", "invite"],
] as const;

/** `/players/:id`: a player's profile, their name, since when they play, their games */
export function ProfilePage() {
    const { id = "" } = useParams();
    const { account } = useAccount();
    const { t } = useTranslation("web");
    const profile = useApi(id, () => api.profile(id));
    if (profile.state === "loading") return <p className="loading">{t("common.loading")}</p>;
    if (profile.state === "failed") return <LoadFailure error={profile.error} />;
    const { displayName, memberSince, games } = profile.data.attributes;
    return (
        <Box
            title={displayName}
            variant="profile"
            actions={ACTIONS.map(([picture, label]) => (
                <button
                    key={picture}
                    type="button"
                    className={`profile-action profile-action-${picture}`}
                    title={t(`profile.${label}`)}
                    aria-label={t(`profile.${label}`)}
                    aria-disabled="true"
                />
            ))}
        >
            <p>{t("players.memberSince", { date: formatDate(memberSince) })}</p>
            <table className="counts">
                <tbody>
                    {COUNTS.map((count) => (
                        <tr key={count}>
                            <th scope="row">{t(`profile.${count}`)}</th>
                            <td>{games[count]}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            {account?.id === profile.data.id && <Link to="/settings">{t("profile.settings")}</Link>}
        </Box>
    );
}
