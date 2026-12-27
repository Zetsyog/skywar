import { useEffect, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ApiError, safeReturnPath } from "@skywar/common";
import { useAccount } from "../account.ts";
import { api } from "../api.ts";
import { PageTitle } from "../components/PageTitle.tsx";
import { errorText } from "../errors.ts";

type SignupState = "loading" | "ready" | "expired" | "unreachable";

/** `/welcome?return=`: an OAuth login new to the site chooses the display name of its account */
export function WelcomePage() {
    const { setAccount } = useAccount();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { t } = useTranslation("web");
    const returnTo = safeReturnPath(params.get("return"));

    const [state, setState] = useState<SignupState>("loading");
    const [name, setName] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        api.signup().then(
            (signup) => {
                setName(signup.attributes.suggestedName);
                setState("ready");
            },
            (e: unknown) => {
                setState(e instanceof ApiError && e.status === 404 ? "expired" : "unreachable");
            },
        );
    }, []);

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        setError(null);
        setBusy(true);
        try {
            setAccount(await api.completeSignup(name));
            await navigate(returnTo, { replace: true });
        } catch (e) {
            if (e instanceof ApiError && e.status === 404) setState("expired");
            else setError(errorText(e));
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            <PageTitle>{t("welcome.title")}</PageTitle>
            {state === "loading" && <p className="center">{t("common.loading")}</p>}
            {state === "unreachable" && (
                <p className="message error" role="alert">
                    {t("common.unreachable")}
                </p>
            )}
            {state === "expired" && (
                <div className="center">
                    <p className="message error" role="alert">
                        {t("welcome.expired")}
                    </p>
                    <Link className="button" to={`/login?return=${encodeURIComponent(returnTo)}`}>
                        {t("welcome.again")}
                    </Link>
                </div>
            )}
            {state === "ready" && (
                <form onSubmit={(e) => void submit(e)}>
                    <p className="center">{t("welcome.text")}</p>
                    <div className="form-grid">
                        <label htmlFor="display-name">{t("welcome.name")}</label>
                        <input
                            id="display-name"
                            className="with-icon icon-player"
                            value={name}
                            onChange={(e) => {
                                setName(e.target.value);
                            }}
                            autoComplete="nickname"
                            required
                        />
                        <span className="form-note">{t("welcome.nameRules")}</span>
                    </div>
                    <div className="form-actions">
                        <button type="submit" disabled={busy}>
                            {t("welcome.submit")}
                        </button>
                    </div>
                    {error && (
                        <p className="message error" role="alert">
                            {error}
                        </p>
                    )}
                </form>
            )}
        </>
    );
}
