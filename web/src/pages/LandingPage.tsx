import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { DevLoginForm } from "../components/DevLoginForm.tsx";
import { IntroFrame } from "../components/IntroFrame.tsx";
import { Providers } from "../components/Providers.tsx";
import { useLoginOptions } from "../login.ts";

/** What someone not logged in sees first: the game to discover on the left, a small login and the signup on the right */
export function LandingPage() {
    const { t } = useTranslation("web");
    const { options } = useLoginOptions();
    const canLogInHere = options && (options.providers.length > 0 || options.devLogin);

    return (
        <IntroFrame>
            <div className="intro-side">
                <p className="tagline">{t("landing.tagline")}</p>
                <Link className="intro-big" to="/present">
                    {t("landing.discover")}
                </Link>
            </div>
            <div className="intro-side">
                {options?.devLogin && <DevLoginForm returnTo="/" small />}
                {options && <Providers providers={options.providers} returnTo="/" small />}
                {!canLogInHere && (
                    <Link className="button" to="/login">
                        {t("landing.login")}
                    </Link>
                )}
                <Link className="intro-big" to="/signup">
                    {t("landing.signup")}
                </Link>
            </div>
        </IntroFrame>
    );
}
