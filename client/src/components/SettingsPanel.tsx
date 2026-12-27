import { useTranslation } from "react-i18next";
import { ApiError, GameStatus, PlayerStatus } from "@skywar/common";
import { useGame } from "../gameContext.ts";
import { remote } from "../remote.ts";
import { SETTING_SECTIONS } from "../settings.ts";

/** Leave the game, after a confirmation */
function GiveUpButton() {
    const { gameInfo, refreshGame, notify } = useGame();
    const { t } = useTranslation("client");
    const { playerId, players, status } = gameInfo.attributes;
    const me = players.find((p) => p.id === playerId);
    if (status !== GameStatus.PLAY || me?.status !== PlayerStatus.ALIVE) return null;
    return (
        <button
            id="give-up-btn"
            onClick={() => {
                if (!window.confirm(t("settings.giveUpConfirm"))) return;
                remote
                    .giveUp()
                    .catch((err: unknown) => {
                        notify(err instanceof ApiError ? err.message : t("error.unreachable"));
                    })
                    .finally(refreshGame);
            }}
        >
            {t("settings.giveUp")}
        </button>
    );
}

/**
 * The display settings, by section, in two columns as in the original (archive/client/jeu/src/Param.hx,
 * `Inter.toggleParam`), the way back to the website and the button to leave the game
 */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
    const { settings, changeSetting } = useGame();
    const { t } = useTranslation("client");
    return (
        <div id="settings-panel" role="dialog" aria-label={t("settings.title")}>
            <header>
                <h2>{t("settings.title")}</h2>
                <button className="close-settings" aria-label={t("settings.close")} onClick={onClose}>
                    ×
                </button>
            </header>
            <div className="settings-sections">
                {SETTING_SECTIONS.map(({ section, settings: keys }) => (
                    <fieldset key={section}>
                        <legend>{t(`settings.section.${section}`)}</legend>
                        {keys.map((key) => (
                            <label key={key}>
                                <span>{t(`settings.setting.${key}`)}</span>
                                <input
                                    type="checkbox"
                                    name={key}
                                    checked={settings[key]}
                                    onChange={(e) => {
                                        changeSetting(key, e.target.checked);
                                    }}
                                />
                            </label>
                        ))}
                    </fieldset>
                ))}
            </div>
            <footer>
                <p className="settings-hint">{t("settings.escHint")}</p>
                <a className="website-link" href="/">
                    {t("common.website")}
                </a>
                <GiveUpButton />
            </footer>
        </div>
    );
}
