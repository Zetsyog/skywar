import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet } from "react-router";
import { visitBanner } from "../header.ts";
import { frameProps, useViewport } from "../useViewport.ts";
import { SiteFooter } from "./SiteFooter.tsx";

/**
 * The frame of the pages a visitor opens, as the original's: one of the four banners with the logo, the menu bar,
 * the page between the riveted sides, the footer. Its page is the route's, or the children when it has any (an error
 * shown outside the routes).
 */
export function VisitorLayout({ children }: { children?: ReactNode }) {
    const { t } = useTranslation("web");
    const frame = useViewport();
    // Picked once per visit, and never changed while the page is open
    const [banner] = useState(() => visitBanner(sessionStorage));

    return (
        <div {...frameProps("site visitor", frame)}>
            <header className="visitor-header">
                <div
                    className="visitor-banner"
                    style={{ backgroundImage: `url("/assets/banner${banner.toString()}.jpg")` }}
                >
                    <Link to="/" className="visitor-logo" aria-label={t("menu.landing")} />
                </div>
                <nav className="visitor-menu" aria-label={t("menu.main")}>
                    <NavLink to="/present">{t("menu.present")}</NavLink>
                    <NavLink to="/signup">{t("menu.signup")}</NavLink>
                    <NavLink to="/login">{t("menu.login")}</NavLink>
                    <NavLink to="/bonus">{t("menu.bonus")}</NavLink>
                </nav>
            </header>
            <main className="site-content">{children ?? <Outlet />}</main>
            <SiteFooter />
        </div>
    );
}
