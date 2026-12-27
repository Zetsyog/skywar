import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Panel } from "../components/Panel.tsx";

/** Any path the site does not have, and anything that is not found: a player, a game not played */
export function NotFoundPage() {
    const { t } = useTranslation("web");
    return (
        <Panel title={t("notFound.title")}>
            <p>{t("notFound.text")}</p>
            <Link to="/">{t("notFound.home")}</Link>
        </Panel>
    );
}
