import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet } from "react-router";
import { useAccount, useLogout } from "../account.ts";

/**
 * The frame of the site's pages, as the original's: the header with its menu bar, the content between the
 * riveted sides, the footer
 */
export function Layout() {
    const { account } = useAccount();
    const logout = useLogout();
    const { t } = useTranslation("web");

    return (
        <div className="site">
            <header className="site-header">
                <Link to="/" className="site-logo" aria-label={t("menu.home")} />
                <nav className="site-menu" aria-label={t("menu.main")}>
                    <NavLink to="/" end>
                        {t("menu.home")}
                    </NavLink>
                    <a href="/play/">{t("menu.play")}</a>
                    {account ? (
                        <>
                            <NavLink to="/settings">{t("menu.settings")}</NavLink>
                            <button type="button" className="link" onClick={() => void logout()}>
                                {t("menu.logout")}
                            </button>
                        </>
                    ) : (
                        <NavLink to="/login">{t("menu.login")}</NavLink>
                    )}
                </nav>
                {account && <span className="site-player">{account.attributes.displayName}</span>}
            </header>
            <main className="site-content">
                <Outlet />
            </main>
            <footer className="site-footer">{t("footer.text")}</footer>
        </div>
    );
}
