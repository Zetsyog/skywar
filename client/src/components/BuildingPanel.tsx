import { useState } from "react";
import { BUILDING_TEXTS, BuildingType, constructionName } from "@skywar/common";
import { asset } from "../assets.ts";

/**
 * Details of a building on the island (archive/client/jeu/src/inter/pan/Building.hx): what it does, its
 * state, and what can be done to it. A finished building can be demolished, after a confirmation, except
 * the townhall. A building not finished yet can be cancelled instead.
 */
/**
 * @returns the illustration of a building, as the original panel loads it: numbered by the building's place in
 * `_Bld` (archive/client/jeu/src/inter/pan/Building.hx display), which BuildingType follows
 */
function artwork(type: BuildingType): string {
    return asset(`building/img${Object.values(BuildingType).indexOf(type).toString()}.jpg`);
}

export function BuildingPanel({
    type,
    progress,
    life,
    maxLife,
    own,
    onDemolish,
    onCancel,
    onClose,
}: {
    type: BuildingType;
    /** From 0 (queued) to 1 (finished) */
    progress: number;
    life: number;
    maxLife: number;
    /** On one of the player's islands: it can be demolished or cancelled; another player's is only shown */
    own: boolean;
    onDemolish: () => void;
    onCancel: () => void;
    onClose: () => void;
}) {
    const [confirming, setConfirming] = useState(false);
    const finished = progress >= 1;
    const name = constructionName(type);

    let actions;
    if (!own) {
        actions = null;
    } else if (!finished) {
        actions = <button onClick={onCancel}>Cancel construction</button>;
    } else if (type === BuildingType.TOWNHALL) {
        actions = null;
    } else if (confirming) {
        actions = (
            <>
                <span>Demolish the {name}?</span>
                <button onClick={onDemolish}>Yes, demolish</button>
                <button
                    onClick={() => {
                        setConfirming(false);
                    }}
                >
                    Keep it
                </button>
            </>
        );
    } else {
        actions = (
            <button
                onClick={() => {
                    setConfirming(true);
                }}
            >
                Demolish
            </button>
        );
    }

    return (
        <div className="building-panel">
            <button className="close" aria-label="Close" onClick={onClose} />
            <img className="artwork" alt={type} src={artwork(type)} />
            <h2>{name}</h2>
            <p className="description">{BUILDING_TEXTS[type]?.description}</p>
            <p className="state">
                {finished
                    ? `Structure: ${life} / ${maxLife}`
                    : `Under construction: ${Math.floor(progress * 100).toString()}%`}
            </p>
            <div className="actions">{actions}</div>
        </div>
    );
}
