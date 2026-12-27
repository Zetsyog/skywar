import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet } from "react-router";
import { useAccount, useLogout } from "../account.ts";
import { counterDigits } from "../header.ts";
import { SiteFooter } from "./SiteFooter.tsx";

/**
 * The frame of a player's pages, as the original's `head_bg.jpg`: the menu in the long dark bar, the brass credit
 * counter, the round buttons (settings, mail, log out), the player's name in the lower bar; then the content between
 * the riveted sides, and the footer
 */
export function PlayerLayout() {
    const { account } = useAccount();
    const logout = useLogout();
    const { t } = useTranslation("web");
    // TODO(rewards): the credit balance, once credits exist
    const credits = 0;
    const counter = counterDigits(credits);

    return (
        <div className="site player">
            <header className="player-header">
                <Link to="/" className="player-logo" aria-label={t("menu.home")} />
                <nav className="player-menu" aria-label={t("menu.main")}>
                    <NavLink to="/" end>
                        {t("menu.home")}
                    </NavLink>
                    <a href="/play/">{t("menu.play")}</a>
                </nav>
                <span className="credit-counter" title={t("header.credits", { count: credits })}>
                    {counter.digits.map((digit, i) => (
                        <span key={i} className="credit-digit">
                            {digit}
                        </span>
                    ))}
                    {counter.more && <span className="credit-more">+</span>}
                </span>
                <Link
                    to="/settings"
                    className="round-button round-settings"
                    aria-label={t("menu.settings")}
                    title={t("menu.settings")}
                />
                <button
                    type="button"
                    className="round-button round-logout"
                    aria-label={t("menu.logout")}
                    title={t("menu.logout")}
                    onClick={() => void logout()}
                />
                {account && <span className="player-name">{account.attributes.displayName}</span>}
            </header>
            <main className="site-content">
                <Outlet />
            </main>
            <SiteFooter />
        </div>
    );
}
