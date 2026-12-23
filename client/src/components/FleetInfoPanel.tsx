import { useState } from "react";
import type { FleetInfo, UnitInfo } from "@skywar/common";
import { asset } from "../assets.ts";

function ShipIcon({ unit, selected, onClick }: { unit: UnitInfo; selected: boolean; onClick: () => void }) {
    const lifeProgress = unit.maxLife > 0 ? unit.life / unit.maxLife : 0;
    return (
        <div className={"ship-icon" + (selected ? " selected" : "")} onClick={onClick}>
            <img className="icon" alt={unit.type} src={asset(`ship/square/${unit.type}.png`)} />
            <div className="life-bar">
                <div className="progress" style={{ width: `${lifeProgress * 100}%` }}></div>
                <span className="life-bar-text">{`${unit.life} / ${unit.maxLife}`}</span>
            </div>
        </div>
    );
}

function ObjectiveSelector() {
    return (
        <div className="objective-selector">
            <button className="send-fleet-btn">Continuer</button>
            <div className="objective" id="oneway"></div>
        </div>
    );
}

/**
 * Fleet details and ship selection. Mount it with a key per fleet so the
 * selection resets when another fleet is shown.
 */
export function FleetInfoPanel({ fleet }: { fleet: FleetInfo }) {
    // ids of the ships not selected; every ship starts selected
    const [unselected, setUnselected] = useState<ReadonlySet<number>>(() => new Set());

    function toggle(id: number) {
        setUnselected((prev) => {
            const next = new Set(prev);
            if (!next.delete(id)) next.add(id);
            return next;
        });
    }

    return (
        <div className="infoPanel" id="fleet-info-panel">
            <h1 className="isle-title">Flotte</h1>
            <ul className="ship-list">
                {fleet.units.map((unit) => (
                    <li key={unit.id}>
                        <ShipIcon
                            unit={unit}
                            selected={!unselected.has(unit.id)}
                            onClick={() => {
                                toggle(unit.id);
                            }}
                        />
                    </li>
                ))}
            </ul>
            <ObjectiveSelector />
            <div className="target-selector"></div>
        </div>
    );
}
