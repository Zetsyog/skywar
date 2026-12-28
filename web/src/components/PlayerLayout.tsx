import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { useAccount, useLogout } from "../account.ts";
import { playUrl } from "../api.ts";
import { counterDigits } from "../header.ts";
import { frameProps, useViewport } from "../useViewport.ts";
import { SiteFooter } from "./SiteFooter.tsx";

/** How often the header asks the server again for the unread mail and the credits, while a page stays open */
const REFRESH_MS = 60_000;

/**
 * The frame of a player's pages, as the original's `head_bg.jpg`: the menu in the long dark bar, the brass credit
 * counter, the round buttons (settings, mail, log out), the player's name in the lower bar; then the content between
 * the riveted sides, and the footer
 */
export function PlayerLayout() {
    const { account, refresh } = useAccount();
    const logout = useLogout();
    const location = useLocation();
    const { t } = useTranslation("web");
    const frame = useViewport();

    // Asked again on each page change (not the first: the provider just asked) and every minute
    const firstPage = useRef(true);
    useEffect(() => {
        if (firstPage.current) {
            firstPage.current = false;
            return;
        }
        refresh();
    }, [location.pathname, refresh]);
    useEffect(() => {
        const timer = setInterval(refresh, REFRESH_MS);
        return () => {
            clearInterval(timer);
        };
    }, [refresh]);

    const credits = account?.meta?.credits ?? 0;
    const currentGame = account?.meta?.currentGame ?? null;
    const unreadMail = account?.meta?.unreadMail ?? 0;
    const counter = counterDigits(credits);
    const mailText = unreadMail > 0 ? t("header.unreadMail", { count: unreadMail }) : t("menu.mail");

    return (
        <div {...frameProps("site player", frame)}>
            <header className="player-header">
                <Link to="/" className="player-logo" aria-label={t("menu.home")} />
                <nav className="player-menu" aria-label={t("menu.main")}>
                    <NavLink to="/" end>
                        {t("menu.home")}
                    </NavLink>
                    {currentGame && <a href={playUrl(currentGame.id)}>{t("menu.play")}</a>}
                    <NavLink to="/players" end>
                        {t("menu.players")}
                    </NavLink>
                    <NavLink to="/history">{t("menu.history")}</NavLink>
                    {account && <NavLink to={`/players/${account.id}`}>{t("menu.profile")}</NavLink>}
                    {account?.meta?.isAdmin && <NavLink to="/admin">{t("menu.admin")}</NavLink>}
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
                <Link
                    to="/mail"
                    className={unreadMail > 0 ? "round-button round-mail unread" : "round-button round-mail"}
                    aria-label={mailText}
                    title={mailText}
                />
                <button
                    type="button"
                    className="round-button round-logout"
                    aria-label={t("menu.logout")}
                    title={t("menu.logout")}
                    onClick={() => void logout()}
                />
                {account && (
                    <Link to={`/players/${account.id}`} className="player-name">
                        {account.attributes.displayName}
                    </Link>
                )}
            </header>
            <main className="site-content">
                <Outlet />
            </main>
            <SiteFooter />
        </div>
    );
}
