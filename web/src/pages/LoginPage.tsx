import { useTranslation } from "react-i18next";
import { Link, Navigate, useSearchParams } from "react-router";
import { safeReturnPath } from "@skywar/common";
import { useAccount } from "../account.ts";
import { DevLoginForm } from "../components/DevLoginForm.tsx";
import { PageTitle } from "../components/PageTitle.tsx";
import { Providers } from "../components/Providers.tsx";
import { useLoginOptions } from "../login.ts";

const LOGIN_ERRORS = ["cancelled", "state", "provider", "taken"] as const;
type LoginError = (typeof LOGIN_ERRORS)[number];

function isLoginError(code: string | null): code is LoginError {
    return LOGIN_ERRORS.includes(code as LoginError);
}

/** `/login?return=&error=`: a button per provider the server offers, and the dev login when it is on */
export function LoginPage() {
    const { account } = useAccount();
    const [params] = useSearchParams();
    const { t } = useTranslation("web");
    const { options, failed } = useLoginOptions();
    const returnTo = safeReturnPath(params.get("return"));
    const errorCode = params.get("error");

    if (account) return <Navigate to={returnTo} replace />;

    return (
        <>
            <PageTitle>{t("login.title")}</PageTitle>
            {isLoginError(errorCode) && (
                <p className="message error" role="alert">
                    {t(`login.error.${errorCode}`)}
                </p>
            )}
            {failed && (
                <p className="message error" role="alert">
                    {t("common.unreachable")}
                </p>
            )}
            {!options && !failed && <p className="center">{t("common.loading")}</p>}
            {options && (
                <>
                    <Providers providers={options.providers} returnTo={returnTo} />
                    {options.devLogin && <DevLoginForm returnTo={returnTo} />}
                    {options.providers.length === 0 && !options.devLogin && <p className="center">{t("login.none")}</p>}
                </>
            )}
            <div className="notes">
                <div className="note">
                    <p>{t("login.noAccount")}</p>
                    <Link to="/signup">{t("login.toSignup")}</Link>
                </div>
            </div>
        </>
    );
}
