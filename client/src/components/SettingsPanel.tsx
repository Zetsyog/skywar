import { useTranslation } from "react-i18next";
import { ApiError, CREATOR_ID, GameStatus, PlayerStatus } from "@skywar/common";
import { useGame } from "../gameContext.ts";
import { GAME_ID, goToSite, remote } from "../remote.ts";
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
 * In a game of the website, before it starts: its creator may start it with the players it has, or cancel it; the
 * others may leave it. Either way, out of the game, the player goes back to the website. A section of its own, at
 * the end of the second column.
 */
function BeforeStartSection() {
    const { gameInfo, refreshGame, notify } = useGame();
    const { t } = useTranslation("client");
    const { playerId, players, islands, status } = gameInfo.attributes;
    if (GAME_ID === null || playerId === null || status !== GameStatus.WAIT) return null;
    const refused = (err: unknown) => {
        notify(err instanceof ApiError ? err.message : t("error.unreachable"));
    };
    const ready = players.length >= 2 && players.every((p) => islands.some((i) => i.attributes.owner?.id === p.id));
    return (
        <fieldset className="game-actions">
            <legend>{t("settings.section.game")}</legend>
            <div className="pre-start">
                {playerId !== CREATOR_ID ? (
                    <button
                        className="pre-start-btn"
                        onClick={() => {
                            remote.leaveGame().then(() => {
                                goToSite("/");
                            }, refused);
                        }}
                    >
                        {t("status.leave")}
                    </button>
                ) : (
                    <>
                        <button
                            className="pre-start-btn"
                            disabled={!ready}
                            title={t("status.startHint")}
                            onClick={() => {
                                remote.startEarly().catch(refused).finally(refreshGame);
                            }}
                        >
                            {t("status.startNow")}
                        </button>
                        <button
                            className="pre-start-btn"
                            onClick={() => {
                                if (!window.confirm(t("status.cancelConfirm"))) return;
                                remote.cancelGame().then(() => {
                                    goToSite("/");
                                }, refused);
                            }}
                        >
                            {t("status.cancel")}
                        </button>
                    </>
                )}
            </div>
        </fieldset>
    );
}

/**
 * The display settings, by section, in two columns as in the original (archive/client/jeu/src/Param.hx,
 * `Inter.toggleParam`), the way back to the website and the buttons to start, cancel, leave or give up the game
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
                <BeforeStartSection />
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
