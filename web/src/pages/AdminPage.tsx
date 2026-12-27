import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { useAccount } from "../account.ts";
import { AccountsTab } from "../components/admin/AccountsTab.tsx";
import { GamesTab } from "../components/admin/GamesTab.tsx";
import { LogTab } from "../components/admin/LogTab.tsx";
import { ReportsTab } from "../components/admin/ReportsTab.tsx";
import { Panel } from "../components/Panel.tsx";

const TABS = ["accounts", "games", "reports", "log"] as const;
type Tab = (typeof TABS)[number];

function isTab(tab: string | null): tab is Tab {
    return TABS.includes(tab as Tab);
}

/** `/admin?tab=`: the accounts, the games, the chat reports and the log, for the admins of the server */
export function AdminPage() {
    const { account } = useAccount();
    const [params] = useSearchParams();
    const { t } = useTranslation("web");
    if (!account?.meta?.isAdmin) {
        return (
            <Panel title={t("forbidden.title")}>
                <p>{t("forbidden.text")}</p>
                <Link to="/">{t("notFound.home")}</Link>
            </Panel>
        );
    }
    const raw = params.get("tab");
    const tab = isTab(raw) ? raw : "accounts";
    return (
        <>
            <h1>{t("admin.title")}</h1>
            <nav className="admin-tabs" aria-label={t("admin.tabs.label")}>
                {TABS.map((name) => (
                    <Link key={name} to={`?tab=${name}`} aria-current={name === tab ? "page" : undefined}>
                        {t(`admin.tabs.${name}`)}
                    </Link>
                ))}
            </nav>
            {tab === "accounts" && <AccountsTab />}
            {tab === "games" && <GamesTab />}
            {tab === "reports" && <ReportsTab />}
            {tab === "log" && <LogTab />}
        </>
    );
}
