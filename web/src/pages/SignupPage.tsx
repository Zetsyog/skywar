import { useTranslation } from "react-i18next";
import { Link, Navigate } from "react-router";
import { useAccount } from "../account.ts";
import { DevLoginForm } from "../components/DevLoginForm.tsx";
import { PageTitle } from "../components/PageTitle.tsx";
import { Providers } from "../components/Providers.tsx";
import { useLoginOptions } from "../login.ts";

/**
 * `/signup`: the providers again, worded for a newcomer. A provider's account new to the site then chooses its
 * display name at `/welcome`, which creates the account.
 */
export function SignupPage() {
    const { account } = useAccount();
    const { t } = useTranslation("web");
    const { options, failed } = useLoginOptions();

    if (account) return <Navigate to="/" replace />;

    return (
        <>
            <PageTitle>{t("signup.title")}</PageTitle>
            <p className="center">{t("signup.text")}</p>
            {failed && (
                <p className="message error" role="alert">
                    {t("common.unreachable")}
                </p>
            )}
            {!options && !failed && <p className="center">{t("common.loading")}</p>}
            {options && (
                <>
                    <Providers providers={options.providers} returnTo="/" signup />
                    {options.devLogin && <DevLoginForm returnTo="/" />}
                    {options.providers.length === 0 && !options.devLogin && <p className="center">{t("login.none")}</p>}
                </>
            )}
            <div className="notes">
                <div className="note">
                    <p>{t("signup.hasAccount")}</p>
                    <Link to="/login">{t("signup.toLogin")}</Link>
                </div>
            </div>
        </>
    );
}
