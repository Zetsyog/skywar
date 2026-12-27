import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import type { PageMeta } from "@skywar/common";

/** The way between the pages of a list: the previous and the next, keeping the rest of the query */
export function Pager({ meta }: { meta: PageMeta }) {
    const [params] = useSearchParams();
    const { t } = useTranslation("web");
    if (meta.pages <= 1) return null;
    const to = (page: number) => {
        const next = new URLSearchParams(params);
        next.set("page", page.toString());
        return `?${next.toString()}`;
    };
    return (
        <nav className="pager" aria-label={t("pager.label")}>
            {meta.page > 1 ? <Link to={to(meta.page - 1)}>{t("pager.previous")}</Link> : <span />}
            <span>{t("pager.page", { page: meta.page, pages: meta.pages })}</span>
            {meta.page < meta.pages ? <Link to={to(meta.page + 1)}>{t("pager.next")}</Link> : <span />}
        </nav>
    );
}
