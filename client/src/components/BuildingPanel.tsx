import { useState } from "react";
import { useTranslation } from "react-i18next";
import { buildingText, BuildingType, constructionName } from "@skywar/common";
import { asset } from "../assets.ts";

/**
 * @returns the illustration of a building, as the original panel loads it: numbered by the building's place in
 * `_Bld` (archive/client/jeu/src/inter/pan/Building.hx display), which BuildingType follows
 */
function artwork(type: BuildingType): string {
    return asset(`building/img${Object.values(BuildingType).indexOf(type).toString()}.jpg`);
}

/**
 * Details of a building on the island, laid out as in the original (archive/client/jeu/src/inter/pan/Building.hx,
 * screenshot 12): its illustration in the arched frame, its name, description and story, then what can be done
 * to it. A finished building can be destroyed, after a confirmation, except the townhall. A building not
 * finished yet can be cancelled instead. A click outside the panel closes it (IsleScreen).
 */
export function BuildingPanel({
    type,
    progress,
    own,
    onDemolish,
    onCancel,
}: {
    type: BuildingType;
    /** From 0 (queued) to 1 (finished) */
    progress: number;
    /** On one of the player's islands: it can be destroyed or cancelled; another player's is only shown */
    own: boolean;
    onDemolish: () => void;
    onCancel: () => void;
}) {
    const [confirming, setConfirming] = useState(false);
    const { t } = useTranslation("client");
    const finished = progress >= 1;
    const name = constructionName(type);
    const texts = buildingText(type);

    let actions;
    if (!own) {
        actions = null;
    } else if (!finished) {
        actions = (
            <button className="panel-btn" onClick={onCancel}>
                {t("common.cancel")}
            </button>
        );
    } else if (type === BuildingType.TOWNHALL) {
        actions = null;
    } else if (confirming) {
        actions = (
            <>
                <p className="confirm">{t("building.confirmQuestion", { name })}</p>
                <button className="panel-btn" onClick={onDemolish}>
                    {t("building.confirmDestroy")}
                </button>
                <button
                    className="panel-btn"
                    onClick={() => {
                        setConfirming(false);
                    }}
                >
                    {t("building.keep")}
                </button>
            </>
        );
    } else {
        actions = (
            <button
                className="panel-btn"
                onClick={() => {
                    setConfirming(true);
                }}
            >
                {t("building.destroy")}
            </button>
        );
    }

    return (
        <div className="building-panel">
            <div className="artwork">
                <img alt={type} src={artwork(type)} />
            </div>
            <div className="texts">
                <h2>{name}</h2>
                <p className="description">{texts?.description}</p>
                <p className="flavour">{texts?.flavour}</p>
                {actions && <div className="actions">{actions}</div>}
            </div>
        </div>
    );
}
