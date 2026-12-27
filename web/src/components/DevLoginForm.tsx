import { useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAccount } from "../account.ts";
import { api } from "../api.ts";
import { errorText } from "../errors.ts";

/**
 * The dev login (on outside production): any name logs in as that player, created the first time. `small` is the
 * landing's, a field and a button; else the visitor's form, the label at the left of the field.
 */
export function DevLoginForm({ returnTo, small = false }: { returnTo: string; small?: boolean }) {
    const { setAccount } = useAccount();
    const navigate = useNavigate();
    const { t } = useTranslation("web");
    const [name, setName] = useState("");
    const [error, setError] = useState<string | null>(null);

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        setError(null);
        try {
            setAccount(await api.devLogin(name));
            await navigate(returnTo, { replace: true });
        } catch (e) {
            setError(errorText(e));
        }
    }

    const field = (
        <input
            id={small ? "dev-name-small" : "dev-name"}
            className="with-icon icon-player"
            value={name}
            onChange={(e) => {
                setName(e.target.value);
            }}
            autoComplete="off"
            required
            {...(small && { "aria-label": t("login.devName"), placeholder: t("login.devName") })}
        />
    );
    const failure = error && (
        <p className="message error" role="alert">
            {error}
        </p>
    );

    if (small) {
        return (
            <form className="intro-login" onSubmit={(e) => void submit(e)} title={t("login.devHint")}>
                {field}
                <button type="submit">{t("login.devSubmit")}</button>
                {failure}
            </form>
        );
    }
    return (
        <form className="dev-login" onSubmit={(e) => void submit(e)}>
            <div className="form-grid">
                <label htmlFor="dev-name">{t("login.devName")}</label>
                {field}
                <span className="form-note">{t("login.devTitle")}</span>
            </div>
            <p className="hint center">{t("login.devHint")}</p>
            <div className="form-actions">
                <button type="submit">{t("login.devSubmit")}</button>
            </div>
            {failure}
        </form>
    );
}
