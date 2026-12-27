import { useTranslation } from "react-i18next";
import { Panel } from "./Panel.tsx";

/** The server did not answer: try again in a moment */
export function Unreachable() {
    const { t } = useTranslation("web");
    return (
        <Panel title={t("unreachable.title")}>
            <p>{t("common.unreachable")}</p>
            <button
                type="button"
                onClick={() => {
                    window.location.reload();
                }}
            >
                {t("unreachable.retry")}
            </button>
        </Panel>
    );
}
