import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Box } from "../components/Box.tsx";

/** Any path the site does not have */
export function NotFoundPage() {
    const { t } = useTranslation("web");
    return (
        <Box title={t("notFound.title")}>
            <p>{t("notFound.text")}</p>
            <Link to="/">{t("notFound.home")}</Link>
        </Box>
    );
}
