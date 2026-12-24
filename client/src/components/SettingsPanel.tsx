import { GameStatus, PlayerStatus } from "@skywar/common";
import { useGame } from "../gameContext.ts";
import { ApiError, remote } from "../remote.ts";
import { SETTING_SECTIONS } from "../settings.ts";

/** Leave the game, after a confirmation */
function GiveUpButton() {
    const { gameInfo, refreshGame, notify } = useGame();
    const { playerId, players, status } = gameInfo.attributes;
    const me = players.find((p) => p.id === playerId);
    if (status !== GameStatus.PLAY || me?.status !== PlayerStatus.ALIVE) return null;
    return (
        <button
            id="give-up-btn"
            onClick={() => {
                if (!window.confirm("Give up? You leave the game for good; your islands stay as they are.")) return;
                remote
                    .giveUp()
                    .catch((err: unknown) => {
                        notify(err instanceof ApiError ? err.message : "Cannot reach the server");
                    })
                    .finally(refreshGame);
            }}
        >
            Give up
        </button>
    );
}

/**
 * The display settings, by section, in two columns as in the original (archive/client/jeu/src/Param.hx,
 * `Inter.toggleParam`), and the button to leave the game
 */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
    const { settings, changeSetting } = useGame();
    return (
        <div id="settings-panel" role="dialog" aria-label="Settings">
            <header>
                <h2>Settings</h2>
                <button className="close-settings" aria-label="Close the settings" onClick={onClose}>
                    ×
                </button>
            </header>
            <div className="settings-sections">
                {SETTING_SECTIONS.map((section) => (
                    <fieldset key={section.title}>
                        <legend>{section.title}</legend>
                        {section.settings.map(({ key, label }) => (
                            <label key={key}>
                                <span>{label}</span>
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
                <p className="settings-hint">Esc opens and closes this panel. The settings are kept in this browser.</p>
                <GiveUpButton />
            </footer>
        </div>
    );
}
