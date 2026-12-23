import { useState } from "react";
import {
    fleetRange,
    fleetSpeed,
    ShipCapacityType,
    type Technology,
    type TravelOptions,
    type UnitInfo,
} from "@skywar/common";
import { asset } from "../assets.ts";

/** What the panel shows the fleet for, with the orders that apply */
export type FleetPanelMode =
    | {
          kind: "stationed";
          /** Nobody owns the island: colonists may land */
          islandIsFree: boolean;
          onSend: (unitIds: number[]) => void;
          onDrop: (unitIds: number[]) => void;
          onScrap: (unitIds: number[]) => void;
      }
    | {
          kind: "travel";
          /** Not on its way back, and its origin is still the player's */
          canCancel: boolean;
          onCancel: () => void;
      };

export interface FleetInfoPanelProps {
    units: UnitInfo[];
    /** The owner's technologies, for the range and speed */
    technologies: Technology[];
    options: TravelOptions;
    onOptionsChange: (options: TravelOptions) => void;
    mode: FleetPanelMode;
}

const isColonist = (unit: UnitInfo) => unit.capacities.some((c) => c.kind === ShipCapacityType.COLONIZATION);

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

/**
 * One way or continuous attack, and auto-land when a colonist is in the fleet
 * (archive/client/jeu/src/inter/pan/Fleet.hx displayStatus)
 */
function ObjectiveSelector({
    options,
    hasColonist,
    onChange,
}: {
    options: TravelOptions;
    hasColonist: boolean;
    onChange: (options: TravelOptions) => void;
}) {
    return (
        <div className="objective-selector">
            <button
                id="oneway"
                className={options.oneShot ? "active" : ""}
                aria-label="One way"
                aria-pressed={options.oneShot}
                title="The fleet goes to the island and comes back if it is occupied"
                onClick={() => {
                    onChange({ ...options, oneShot: true });
                }}
            />
            <button
                id="round"
                className={options.oneShot ? "" : "active"}
                aria-label="Continuous attack"
                aria-pressed={!options.oneShot}
                title="The fleet attacks the island again and again while it is occupied"
                onClick={() => {
                    onChange({ ...options, oneShot: false });
                }}
            />
            <button
                id="autodrop"
                className={hasColonist && options.autoColonize ? "active" : ""}
                aria-label="Auto-land"
                aria-pressed={hasColonist && options.autoColonize}
                disabled={!hasColonist}
                title="A unit with colonisation lands on the island if nobody holds it"
                onClick={() => {
                    onChange({ ...options, autoColonize: !options.autoColonize });
                }}
            />
        </div>
    );
}

function ActionButton({
    label,
    disabled = false,
    onClick,
}: {
    label: string;
    disabled?: boolean;
    onClick: () => void;
}) {
    return (
        <button className="send-fleet-btn" disabled={disabled} onClick={onClick}>
            {label}
        </button>
    );
}

/**
 * A fleet's units, range and speed, with its orders: send, land and scrap for units on
 * an island, call back for a fleet in flight. Mount it with a key per fleet so the
 * selection resets when another fleet is shown.
 */
export function FleetInfoPanel({ units, technologies, options, onOptionsChange, mode }: FleetInfoPanelProps) {
    // ids of the ships not selected; every ship starts selected
    const [unselected, setUnselected] = useState<ReadonlySet<number>>(() => new Set());
    const canSelect = mode.kind === "stationed";
    const selected = canSelect ? units.filter((u) => !unselected.has(u.id)) : units;
    const selectedIds = selected.map((u) => u.id);
    const hasColonist = selected.some(isColonist);

    function toggle(id: number) {
        if (!canSelect) return;
        setUnselected((prev) => {
            const next = new Set(prev);
            if (!next.delete(id)) next.add(id);
            return next;
        });
    }

    return (
        <div className="infoPanel" id="fleet-info-panel">
            <h1 className="isle-title">{mode.kind === "travel" ? "Fleet in flight" : "Fleet"}</h1>
            <ul className="ship-list">
                {units.map((unit) => (
                    <li key={unit.id}>
                        <ShipIcon
                            unit={unit}
                            selected={!canSelect || !unselected.has(unit.id)}
                            onClick={() => {
                                toggle(unit.id);
                            }}
                        />
                    </li>
                ))}
            </ul>
            <p className="fleet-stats">
                {`Range ${fleetRange(selected, technologies).toString()} · Speed ${fleetSpeed(selected, technologies).toString()}`}
            </p>
            <ObjectiveSelector options={options} hasColonist={hasColonist} onChange={onOptionsChange} />
            <div className="fleet-actions">
                {mode.kind === "stationed" ? (
                    <>
                        <ActionButton
                            label="Send"
                            disabled={selected.length === 0}
                            onClick={() => {
                                mode.onSend(selectedIds);
                            }}
                        />
                        {mode.islandIsFree && (
                            <ActionButton
                                label="Land"
                                disabled={!hasColonist}
                                onClick={() => {
                                    // Lang.hx DROP_FLEET_CONFIRM
                                    if (window.confirm("Land the selected colonists on this island?")) {
                                        mode.onDrop(selected.filter(isColonist).map((u) => u.id));
                                    }
                                }}
                            />
                        )}
                        <ActionButton
                            label="Scrap"
                            disabled={selected.length === 0}
                            onClick={() => {
                                // Lang.hx DELETE_FLEET_CONFIRM
                                if (
                                    window.confirm(`Scrap ${selected.length.toString()} unit(s)? Nothing is refunded.`)
                                ) {
                                    mode.onScrap(selectedIds);
                                }
                            }}
                        />
                    </>
                ) : (
                    <ActionButton
                        label="Back"
                        disabled={!mode.canCancel}
                        onClick={() => {
                            // Lang.hx CANCEL_FLEET_CONFIRM
                            if (window.confirm("Call this fleet back to the island it left from?")) mode.onCancel();
                        }}
                    />
                )}
            </div>
        </div>
    );
}
