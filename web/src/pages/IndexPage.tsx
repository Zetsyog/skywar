import { useTranslation } from "react-i18next";
import { useAccount } from "../account.ts";
import { PlayerLayout } from "../components/PlayerLayout.tsx";
import { Unreachable } from "../components/Unreachable.tsx";
import { VisitorLayout } from "../components/VisitorLayout.tsx";
import { LandingPage } from "./LandingPage.tsx";

/** `/`: the site's frame around the home page for a player logged in, the landing page for anyone else */
export function IndexPage() {
    const { account, loading, unreachable } = useAccount();
    const { t } = useTranslation("web");
    if (loading) return <p className="loading">{t("common.loading")}</p>;
    if (unreachable) {
        return (
            <VisitorLayout>
                <Unreachable />
            </VisitorLayout>
        );
    }
    return account ? <PlayerLayout /> : <LandingPage />;
}
