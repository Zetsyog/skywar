import { useTranslation } from "react-i18next";
import { Link } from "react-router";

/** Where the project's code is: the instance's support, as the original's footer had its own */
export const SOURCE_URL = "https://github.com/Zetsyog/skywar";

/** The guide for new players */
const HOW_TO_PLAY_URL = `${SOURCE_URL}/blob/main/docs/HOW_TO_PLAY.md`;

/** The bottom of the frame, under every page but the landing: how to play, the bonus, the code, the credits */
export function SiteFooter() {
    const { t } = useTranslation("web");
    return (
        <footer className="site-footer">
            <a href={HOW_TO_PLAY_URL}>{t("footer.howToPlay")}</a>
            {" | "}
            <Link to="/bonus">{t("footer.bonus")}</Link>
            {" | "}
            <a href={SOURCE_URL}>{t("footer.source")}</a>
            {" - "}
            {t("footer.credits")}
        </footer>
    );
}
