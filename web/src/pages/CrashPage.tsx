import { useTranslation } from "react-i18next";
import { useRouteError } from "react-router";
import { Panel } from "../components/Panel.tsx";
import { VisitorLayout } from "../components/VisitorLayout.tsx";

/** A page that failed to draw: the error panel in a frame of its own, instead of a blank page */
export function CrashPage() {
    const error = useRouteError();
    const { t } = useTranslation("web");
    console.error("the page failed to draw:", error);
    return (
        <VisitorLayout>
            <Panel title={t("crash.title")}>
                <p>{t("crash.text")}</p>
                <a href="/">{t("notFound.home")}</a>
            </Panel>
        </VisitorLayout>
    );
}
