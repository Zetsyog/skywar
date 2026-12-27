import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { IntroFrame } from "../components/IntroFrame.tsx";

/** What someone not logged in sees first */
export function LandingPage() {
    const { t } = useTranslation("web");
    return (
        <IntroFrame>
            <p className="tagline">{t("landing.tagline")}</p>
            <Link className="button" to="/login">
                {t("landing.login")}
            </Link>
        </IntroFrame>
    );
}
