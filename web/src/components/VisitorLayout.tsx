import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet } from "react-router";
import { visitBanner } from "../header.ts";
import { SiteFooter } from "./SiteFooter.tsx";

/**
 * The frame of the pages a visitor opens, as the original's: one of the four banners with the logo, the menu bar,
 * the page between the riveted sides, the footer
 */
export function VisitorLayout() {
    const { t } = useTranslation("web");
    // Picked once per visit, and never changed while the page is open
    const [banner] = useState(() => visitBanner(sessionStorage));

    return (
        <div className="site visitor">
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
            <main className="site-content">
                <Outlet />
            </main>
            <SiteFooter />
        </div>
    );
}
