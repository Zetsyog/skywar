import { useTranslation } from "react-i18next";
import { useAccount } from "../account.ts";
import { Box } from "../components/Box.tsx";

/** The home page of a player logged in: back to the game */
export function HomePage() {
    const { account } = useAccount();
    const { t } = useTranslation("web");
    if (!account) return null;
    return (
        <Box title={t("home.greeting", { name: account.attributes.displayName })}>
            <p>{t("home.text")}</p>
            <a className="button" href="/play/">
                {t("home.play")}
            </a>
        </Box>
    );
}
