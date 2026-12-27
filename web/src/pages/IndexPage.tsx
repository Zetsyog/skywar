import { useTranslation } from "react-i18next";
import { useAccount } from "../account.ts";
import { Layout } from "../components/Layout.tsx";
import { LandingPage } from "./LandingPage.tsx";

/** `/`: the site's frame around the home page for a player logged in, the landing page for anyone else */
export function IndexPage() {
    const { account, loading, unreachable } = useAccount();
    const { t } = useTranslation("web");
    if (loading) return <p className="loading">{t("common.loading")}</p>;
    if (unreachable) return <p className="loading">{t("common.unreachable")}</p>;
    return account ? <Layout /> : <LandingPage />;
}
