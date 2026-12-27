import { useEffect, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { safeReturnPath, type LoginOptionsInfo } from "@skywar/common";
import { useAccount } from "../account.ts";
import { api, loginUrl } from "../api.ts";
import { IntroFrame } from "../components/IntroFrame.tsx";
import { errorText } from "../errors.ts";

const LOGIN_ERRORS = ["cancelled", "state", "provider"] as const;
type LoginError = (typeof LOGIN_ERRORS)[number];

function isLoginError(code: string | null): code is LoginError {
    return LOGIN_ERRORS.includes(code as LoginError);
}

/** `/login?return=&error=`: a button per provider the server offers, and the dev login when it is on */
export function LoginPage() {
    const { account, setAccount } = useAccount();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { t } = useTranslation("web");
    const returnTo = safeReturnPath(params.get("return"));
    const errorCode = params.get("error");

    const [options, setOptions] = useState<LoginOptionsInfo["attributes"] | null>(null);
    const [failed, setFailed] = useState(false);
    const [devName, setDevName] = useState("");
    const [devError, setDevError] = useState<string | null>(null);

    useEffect(() => {
        api.loginOptions().then(
            (info) => {
                setOptions(info.attributes);
            },
            () => {
                setFailed(true);
            },
        );
    }, []);

    if (account) return <Navigate to={returnTo} replace />;

    async function devLogin(event: SubmitEvent) {
        event.preventDefault();
        setDevError(null);
        try {
            setAccount(await api.devLogin(devName));
            await navigate(returnTo, { replace: true });
        } catch (e) {
            setDevError(errorText(e));
        }
    }

    return (
        <IntroFrame>
            <h1>{t("login.title")}</h1>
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
            {!options && !failed && <p>{t("common.loading")}</p>}
            {options && (
                <>
                    <ul className="providers">
                        {options.providers.map((provider) => (
                            <li key={provider.id}>
                                <a className="button" href={loginUrl(provider.id, returnTo)}>
                                    {t("login.with", { provider: provider.label })}
                                </a>
                            </li>
                        ))}
                    </ul>
                    {options.devLogin && (
                        <form className="dev-login" onSubmit={(e) => void devLogin(e)}>
                            <h2>{t("login.devTitle")}</h2>
                            <p className="hint">{t("login.devHint")}</p>
                            <label>
                                {t("login.devName")}
                                <input
                                    value={devName}
                                    onChange={(e) => {
                                        setDevName(e.target.value);
                                    }}
                                    autoComplete="off"
                                    required
                                />
                            </label>
                            <button type="submit">{t("login.devSubmit")}</button>
                            {devError && (
                                <p className="message error" role="alert">
                                    {devError}
                                </p>
                            )}
                        </form>
                    )}
                    {options.providers.length === 0 && !options.devLogin && <p>{t("login.none")}</p>}
                </>
            )}
        </IntroFrame>
    );
}
