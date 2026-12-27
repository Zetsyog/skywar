import { useTranslation } from "react-i18next";
import { Navigate, Outlet, useLocation } from "react-router";
import { useAccount } from "../account.ts";
import { Unreachable } from "./Unreachable.tsx";
import { VisitorLayout } from "./VisitorLayout.tsx";

/** The pages behind it need a login: someone logged out goes to the login page, and back here afterwards */
export function RequireAccount() {
    const { account, loading, unreachable } = useAccount();
    const location = useLocation();
    const { t } = useTranslation("web");
    if (loading) return <p className="loading">{t("common.loading")}</p>;
    // Nobody can tell whether someone is logged in: not a reason to ask them to log in
    if (unreachable) {
        return (
            <VisitorLayout>
                <Unreachable />
            </VisitorLayout>
        );
    }
    if (!account) {
        const back = encodeURIComponent(location.pathname + location.search);
        return <Navigate to={`/login?return=${back}`} replace />;
    }
    return <Outlet />;
}
