import { useGame } from "../gameContext.ts";
import { SETTING_SECTIONS } from "../settings.ts";

/** The display settings, by section (archive/client/jeu/src/Param.hx, `Inter.toggleParam`) */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
    const { settings, changeSetting } = useGame();
    return (
        <div id="settings-panel" role="dialog" aria-label="Settings">
            <button className="close-settings" aria-label="Close the settings" onClick={onClose}>
                ×
            </button>
            <h2>Settings</h2>
            {SETTING_SECTIONS.map((section) => (
                <fieldset key={section.title}>
                    <legend>{section.title}</legend>
                    {section.settings.map(({ key, label }) => (
                        <label key={key}>
                            <input
                                type="checkbox"
                                name={key}
                                checked={settings[key]}
                                onChange={(e) => {
                                    changeSetting(key, e.target.checked);
                                }}
                            />{" "}
                            {label}
                        </label>
                    ))}
                </fieldset>
            ))}
            <p className="settings-hint">Esc opens and closes this panel. The settings are kept in this browser.</p>
        </div>
    );
}
