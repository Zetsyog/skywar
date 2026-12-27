import { useTranslation } from "react-i18next";
import { useAccount } from "../account.ts";
import { Box } from "../components/Box.tsx";
import { RacePicker } from "../components/RacePicker.tsx";

/** The home page of a player logged in: back to the game they are in, or the start of a new one */
export function HomePage() {
    const { account } = useAccount();
    const { t } = useTranslation("web");
    if (!account) return null;
    const current = account.meta?.currentGame ?? null;
    return (
        <>
            <Box title={t("home.greeting", { name: account.attributes.displayName })}>
                {current ? (
                    <>
                        <p>{t(current.status === "playing" ? "home.playing" : "home.waiting", { id: current.id })}</p>
                        {/* TODO(playing): /play/:gid once the client takes the game from the URL */}
                        <a className="action-button action-continue" href="/play/">
                            {t("home.back")}
                        </a>
                    </>
                ) : (
                    <p>{t("home.text")}</p>
                )}
            </Box>
            {!current && <RacePicker />}
        </>
    );
}
