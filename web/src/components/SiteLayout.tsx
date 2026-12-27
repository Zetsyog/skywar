import { useTranslation } from "react-i18next";
import { useAccount } from "../account.ts";
import { PlayerLayout } from "./PlayerLayout.tsx";
import { VisitorLayout } from "./VisitorLayout.tsx";

/** The frame of the pages anyone may open, such as an error: the player's header when logged in, else the visitor's */
export function SiteLayout() {
    const { account, loading } = useAccount();
    const { t } = useTranslation("web");
    if (loading) return <p className="loading">{t("common.loading")}</p>;
    return account ? <PlayerLayout /> : <VisitorLayout />;
}
