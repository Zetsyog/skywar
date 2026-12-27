import { useTranslation } from "react-i18next";
import { Link, Navigate, useSearchParams } from "react-router";
import { safeReturnPath } from "@skywar/common";
import { useAccount } from "../account.ts";
import { DevLoginForm } from "../components/DevLoginForm.tsx";
import { PageTitle } from "../components/PageTitle.tsx";
import { Panel } from "../components/Panel.tsx";
import { Providers } from "../components/Providers.tsx";
import { Unreachable } from "../components/Unreachable.tsx";
import { formatDateTime } from "../i18n.ts";
import { useLoginOptions } from "../login.ts";

const LOGIN_ERRORS = ["cancelled", "state", "provider", "taken"] as const;
type LoginError = (typeof LOGIN_ERRORS)[number];

function isLoginError(code: string | null): code is LoginError {
    return LOGIN_ERRORS.includes(code as LoginError);
}

/** Why the account cannot log in, and until when */
function BannedPanel({ reason, until }: { reason: string; until: string | null }) {
    const { t } = useTranslation("web");
    return (
        <Panel title={t("login.banned.title")}>
            <p>{t("login.banned.text", { reason })}</p>
            <p>
                {until !== null && !Number.isNaN(Date.parse(until))
                    ? t("login.banned.until", { date: formatDateTime(until) })
                    : t("login.banned.forGood")}
            </p>
        </Panel>
    );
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
                <Panel title={t("login.error.title")}>
                    <p>{t(`login.error.${errorCode}`)}</p>
                </Panel>
            )}
            {errorCode === "banned" && <BannedPanel reason={params.get("reason") ?? ""} until={params.get("until")} />}
            {failed && <Unreachable />}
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
