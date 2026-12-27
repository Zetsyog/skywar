import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import type { PageMeta } from "@skywar/common";

/**
 * The way between the pages of a list, with the original's arrows (icons/home, back, next, end): the first, the
 * previous, the next and the last page, keeping the rest of the query. An arrow that leads nowhere is greyed.
 */
export function Pager({ meta }: { meta: PageMeta }) {
    const [params] = useSearchParams();
    const { t } = useTranslation("web");
    if (meta.pages <= 1) return null;
    const arrow = (picture: string, label: string, page: number, enabled: boolean) => {
        const className = `pager-arrow pager-${picture}`;
        if (!enabled) return <span className={className} aria-hidden="true" />;
        const next = new URLSearchParams(params);
        next.set("page", page.toString());
        return <Link className={className} to={`?${next.toString()}`} aria-label={label} title={label} />;
    };
    const first = meta.page > 1;
    const last = meta.page < meta.pages;
    return (
        <nav className="pager" aria-label={t("pager.label")}>
            {arrow("home", t("pager.first"), 1, first)}
            {arrow("back", t("pager.previous"), meta.page - 1, first)}
            <span className="pager-page">{t("pager.page", { page: meta.page, pages: meta.pages })}</span>
            {arrow("next", t("pager.next"), meta.page + 1, last)}
            {arrow("end", t("pager.last"), meta.pages, last)}
        </nav>
    );
}
