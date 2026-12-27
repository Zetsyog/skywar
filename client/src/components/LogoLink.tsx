import { useTranslation } from "react-i18next";

/**
 * The big Skywar logo of the backdrop (0_play_bg.jpg) leads back to the website, once the player says so. Its area
 * stops at the top of the game, so that it never takes a click meant for the game.
 */
export function LogoLink() {
    const { t } = useTranslation("client");
    return (
        <a
            id="logo-link"
            href="/"
            aria-label={t("common.website")}
            title={t("common.website")}
            onClick={(event) => {
                if (!window.confirm(t("common.websiteConfirm"))) event.preventDefault();
            }}
        />
    );
}
