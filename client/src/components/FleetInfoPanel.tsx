import { useState } from "react";
import {
    BUILDING_CATEGORY_TEXTS,
    BuildingCategory,
    fleetRange,
    fleetSpeed,
    ShipCapacityType,
    type Technology,
    type TravelOptions,
    type UnitInfo,
} from "@skywar/common";
import { asset } from "../assets.ts";
import { FLEET_MODE_HELP, type TitledHelp } from "../help.ts";
import { useHint } from "../hint.ts";
import { ConstructionHint } from "./ConstructionHint.tsx";
import { HintTitle } from "./HintTitle.tsx";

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
    /** The chance of each target priority, by rank: as many priorities as percents can be set */
    targetPercents: number[];
    options: TravelOptions;
    onOptionsChange: (options: TravelOptions) => void;
    mode: FleetPanelMode;
    /** Show the player's previous (-1) or next (+1) fleet (archive/client/jeu/src/inter/Map.hx selectNextFleet) */
    onCycle?: (step: number) => void;
}

const isColonist = (unit: UnitInfo) => unit.capacities.some((c) => c.kind === ShipCapacityType.COLONIZATION);

/** A unit of the fleet; its hint gives its stats (archive/client/jeu/src/inter/pan/Fleet.hx, Lang.hx getShipDesc) */
function ShipIcon({ unit, selected, onClick }: { unit: UnitInfo; selected: boolean; onClick: () => void }) {
    const lifeProgress = unit.maxLife > 0 ? unit.life / unit.maxLife : 0;
    const hint = useHint(<ConstructionHint type={unit.type} technologies={[]} unit={unit} />, { force: true });
    return (
        <div className={"ship-icon" + (selected ? " selected" : "")} onClick={onClick} {...hint}>
            <img className="icon" alt={unit.type} src={asset(`ship/square/${unit.type}.png`)} />
            <div className="life-bar">
                <div className="progress" style={{ width: `${lifeProgress * 100}%` }}></div>
                <span className="life-bar-text">{`${unit.life} / ${unit.maxLife}`}</span>
            </div>
        </div>
    );
}

/** A fleet mode button, with its title and description in the hint (Fleet.hx displayStatus) */
function ModeButton({
    id,
    help,
    active,
    disabled = false,
    onClick,
}: {
    id: string;
    help: TitledHelp;
    active: boolean;
    disabled?: boolean;
    onClick: () => void;
}) {
    const hint = useHint(<HintTitle title={help.title}>{help.text}</HintTitle>, { force: true });
    return (
        <button
            id={id}
            className={active ? "active" : ""}
            aria-label={help.title}
            aria-pressed={active}
            disabled={disabled}
            {...hint}
            onClick={onClick}
        />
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
            <ModeButton
                id="oneway"
                help={FLEET_MODE_HELP.oneWay}
                active={options.oneShot}
                onClick={() => {
                    onChange({ ...options, oneShot: true });
                }}
            />
            <ModeButton
                id="round"
                help={FLEET_MODE_HELP.round}
                active={!options.oneShot}
                onClick={() => {
                    onChange({ ...options, oneShot: false });
                }}
            />
            <ModeButton
                id="autodrop"
                help={FLEET_MODE_HELP.autoDrop}
                active={hasColonist && options.autoColonize}
                disabled={!hasColonist}
                onClick={() => {
                    onChange({ ...options, autoColonize: !options.autoColonize });
                }}
            />
        </div>
    );
}

/** A target priority, with what it strikes in the hint (Fleet.hx FLEET_STRIKE) */
function PriorityButton({
    category,
    percent,
    onClick,
}: {
    category: BuildingCategory;
    /** Its chance, when it is chosen */
    percent: number | undefined;
    onClick: () => void;
}) {
    const text = BUILDING_CATEGORY_TEXTS[category];
    const hint = useHint(`Strike first ${text.description}`);
    return (
        <button
            className={percent === undefined ? "" : "active"}
            aria-pressed={percent !== undefined}
            {...hint}
            onClick={onClick}
        >
            {text.name} <span className="percent">{percent === undefined ? "-" : `${String(percent)}%`}</span>
        </button>
    );
}

const CATEGORIES: readonly BuildingCategory[] = Object.values(BuildingCategory).filter(
    (c): c is BuildingCategory => typeof c === "number",
);

/**
 * What the fleet hits first once no ship defends the island: a building category or the
 * inhabitants per rank, each with its chance (archive/client/jeu/src/inter/pan/Fleet.hx displayObjectives)
 */
function PrioritySelector({
    options,
    percents,
    onChange,
}: {
    options: TravelOptions;
    percents: readonly number[];
    onChange: (options: TravelOptions) => void;
}) {
    const { priorities } = options;
    function toggle(category: BuildingCategory) {
        if (priorities.includes(category)) {
            onChange({ ...options, priorities: priorities.filter((p) => p !== category) });
        } else if (priorities.length < percents.length) {
            onChange({ ...options, priorities: [...priorities, category] });
        }
    }
    return (
        <div className="priority-selector">
            <p className="priority-title">
                {percents.length === 0 ? "Targets: chosen at random" : "Targets to strike first"}
            </p>
            {percents.length > 0 && (
                <ul>
                    {CATEGORIES.map((category) => {
                        const rank = priorities.indexOf(category);
                        return (
                            <li key={category}>
                                <PriorityButton
                                    category={category}
                                    percent={rank >= 0 ? percents[rank] : undefined}
                                    onClick={() => {
                                        toggle(category);
                                    }}
                                />
                            </li>
                        );
                    })}
                </ul>
            )}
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
export function FleetInfoPanel({
    units,
    technologies,
    targetPercents,
    options,
    onOptionsChange,
    mode,
    onCycle,
}: FleetInfoPanelProps) {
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
            <h1 className="isle-title">
                {onCycle && (
                    <button
                        className="fleet-cycle prev"
                        aria-label="Previous fleet"
                        onClick={() => {
                            onCycle(-1);
                        }}
                    >
                        ◀
                    </button>
                )}
                {mode.kind === "travel" ? "Fleet in flight" : "Fleet"}
                {onCycle && (
                    <button
                        className="fleet-cycle next"
                        aria-label="Next fleet"
                        onClick={() => {
                            onCycle(1);
                        }}
                    >
                        ▶
                    </button>
                )}
            </h1>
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
            <PrioritySelector options={options} percents={targetPercents} onChange={onOptionsChange} />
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
