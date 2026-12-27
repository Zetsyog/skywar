import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

/** The original's intro picture, the floating island under the logo, with its frame holding the page */
export function IntroFrame({ children }: { children: ReactNode }) {
    const { t } = useTranslation("web");
    return (
        <div className="intro">
            <div className="intro-frame">{children}</div>
            <p className="intro-copyright">{t("footer.credits")}</p>
        </div>
    );
}
