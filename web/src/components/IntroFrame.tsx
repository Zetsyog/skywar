import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { INTRO_WIDTH, useViewport } from "../useViewport.ts";

/**
 * The original's intro picture, the floating island under the logo, with its frame holding the page. A tablet that is
 * narrower than the picture zooms it; a phone gets the island as a banner, and the frame's content under it.
 */
export function IntroFrame({ children }: { children: ReactNode }) {
    const { t } = useTranslation("web");
    const { viewport, width } = useViewport();
    const compact = viewport === "phone";
    const style: CSSProperties | undefined =
        viewport === "tablet" && width < INTRO_WIDTH ? { zoom: width / INTRO_WIDTH } : undefined;
    return (
        <div className={compact ? "intro compact" : "intro"} style={style}>
            <div className="intro-frame">{children}</div>
            <p className="intro-copyright">{t("footer.credits")}</p>
        </div>
    );
}
