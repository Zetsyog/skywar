import { useEffect, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import {
    buildingCategoryText,
    BuildingCategory,
    ShipCapacityType,
    type TravelOptions,
    type UnitInfo,
} from "@skywar/common";
import { asset } from "../assets.ts";
import { fleetModeHelp, type TitledHelp } from "../help.ts";
import { useHint } from "../hint.ts";
import { formatShortDuration } from "../time.ts";
import { ConstructionHint } from "./ConstructionHint.tsx";
import { HintTitle } from "./HintTitle.tsx";
import type { AskConfirm } from "./MessageBox.tsx";

/** What the panel shows the fleet for, with the orders that apply */
export type FleetPanelMode =
    | {
          /** The player's units on an island */
          kind: "stationed";
          /** Nobody owns the island: colonists may land */
          islandIsFree: boolean;
          onSend: (unitIds: number[]) => void;
          onDrop: (unitIds: number[]) => void;
          onScrap: (unitIds: number[]) => void;
      }
    | {
          /** The player's fleet in flight */
          kind: "travel";
          /** Not on its way back, and its origin is still the player's */
          canCancel: boolean;
          onCancel: () => void;
      }
    | {
          /** Another player's fleet, on an island or in flight: only its units are shown */
          kind: "foreign";
      };

export interface FleetInfoPanelProps {
    units: UnitInfo[];
    /** The chance of each target priority, by rank: as many priorities as percents can be set */
    targetPercents: number[];
    options: TravelOptions;
    onOptionsChange: (options: TravelOptions) => void;
    mode: FleetPanelMode;
    /** Asks the player to confirm an order */
    onConfirm: AskConfirm;
    /** Milliseconds until a fleet in flight arrives */
    remainingMs?: number;
    /** Show the player's previous (-1) or next (+1) fleet (archive/client/jeu/src/inter/Map.hx selectNextFleet) */
    onCycle?: (step: number) => void;
    /** The ships selected changed (the map shows their range) */
    onSelectionChange?: (unitIds: number[]) => void;
}

const isColonist = (unit: UnitInfo) => unit.capacities.some((c) => c.kind === ShipCapacityType.COLONIZATION);

/** A unit of the fleet; its hint gives its stats (archive/client/jeu/src/inter/pan/Fleet.hx, Lang.hx getShipDesc) */
function ShipIcon({
    unit,
    selected,
    onClick,
    onDoubleClick,
}: {
    unit: UnitInfo;
    selected: boolean;
    onClick: (event: MouseEvent) => void;
    onDoubleClick: (event: MouseEvent) => void;
}) {
    const lifeProgress = unit.maxLife > 0 ? Math.min(1, unit.life / unit.maxLife) : 0;
    const hint = useHint(<ConstructionHint type={unit.type} technologies={[]} unit={unit} />, { force: true });
    return (
        <div
            className={"ship-icon" + (selected ? " selected" : "")}
            onClick={onClick}
            onDoubleClick={onDoubleClick}
            {...hint}
        >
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
 * One way or continuous attack, and auto-land when a colonist is in the fleet, with the time left
 * for a fleet in flight (archive/client/jeu/src/inter/pan/Fleet.hx displayStatus, update)
 */
function MissionBox({
    options,
    hasColonist,
    remainingMs,
    onChange,
}: {
    options: TravelOptions;
    hasColonist: boolean;
    remainingMs: number | undefined;
    onChange: (options: TravelOptions) => void;
}) {
    return (
        <div className="objective-selector">
            <ModeButton
                id="oneway"
                help={fleetModeHelp("oneWay")}
                active={options.oneShot}
                onClick={() => {
                    onChange({ ...options, oneShot: true });
                }}
            />
            <ModeButton
                id="round"
                help={fleetModeHelp("round")}
                active={!options.oneShot}
                onClick={() => {
                    onChange({ ...options, oneShot: false });
                }}
            />
            <ModeButton
                id="autodrop"
                help={fleetModeHelp("autoDrop")}
                active={hasColonist && options.autoColonize}
                disabled={!hasColonist}
                onClick={() => {
                    onChange({ ...options, autoColonize: !options.autoColonize });
                }}
            />
            <span className="fleet-time">{remainingMs === undefined ? "" : formatShortDuration(remainingMs)}</span>
        </div>
    );
}

/** A target priority: its chance, then its name, with what it strikes in the hint (Fleet.hx FLEET_STRIKE) */
function PriorityButton({
    category,
    percent,
    disabled,
    onClick,
}: {
    category: BuildingCategory;
    /** Its chance, when it is chosen */
    percent: number | undefined;
    disabled: boolean;
    onClick: () => void;
}) {
    const { t } = useTranslation("client");
    const text = buildingCategoryText(category);
    const hint = useHint(t("fleet.strikeFirst", { target: text.description }));
    return (
        <button
            className={percent === undefined ? "" : "active"}
            aria-pressed={percent !== undefined}
            disabled={disabled}
            {...hint}
            onClick={onClick}
        >
            <span className="percent">{percent === undefined ? "-" : `${String(percent)}%`}</span>
            <span className="name">{text.name}</span>
        </button>
    );
}

const CATEGORIES: readonly BuildingCategory[] = Object.values(BuildingCategory).filter(
    (c): c is BuildingCategory => typeof c === "number",
);

/**
 * What the fleet hits first once no ship defends the island: a building category or the
 * inhabitants per rank, each with its chance (archive/client/jeu/src/inter/pan/Fleet.hx attachObjectives)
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
    const { t } = useTranslation("client");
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
            <h2 className="priority-title">{t("fleet.targets")}</h2>
            <ul>
                {CATEGORIES.map((category) => {
                    const rank = priorities.indexOf(category);
                    return (
                        <li key={category}>
                            <PriorityButton
                                category={category}
                                percent={rank >= 0 ? percents[rank] : undefined}
                                disabled={percents.length === 0}
                                onClick={() => {
                                    toggle(category);
                                }}
                            />
                        </li>
                    );
                })}
            </ul>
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

/** @returns whether the key press comes from a field the player types in */
function isTyping(event: KeyboardEvent): boolean {
    const target = event.target;
    return (
        target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
    );
}

/**
 * A fleet's units, with its orders: send and land for the player's units on an island (Delete
 * scraps them), call back for the player's fleet in flight, nothing for another player's fleet.
 * Mount it with a key per fleet so the selection resets when another fleet is shown
 * (archive/client/jeu/src/inter/pan/Fleet.hx).
 */
export function FleetInfoPanel({
    units,
    targetPercents,
    options,
    onOptionsChange,
    mode,
    onConfirm,
    remainingMs,
    onCycle,
    onSelectionChange,
}: FleetInfoPanelProps) {
    const { t } = useTranslation("client");
    // ids of the ships not selected; every ship starts selected
    const [unselected, setUnselected] = useState<ReadonlySet<number>>(() => new Set());
    const canSelect = mode.kind === "stationed";
    const selected = canSelect ? units.filter((u) => !unselected.has(u.id)) : units;
    const selectedIds = selected.map((u) => u.id);
    const selectionKey = selectedIds.join(",");
    const hasColonist = selected.some(isColonist);

    useEffect(() => {
        onSelectionChange?.(selectionKey === "" ? [] : selectionKey.split(",").map(Number));
    }, [selectionKey, onSelectionChange]);

    // Fleet.hx keyPress: Delete scraps the selected ships
    const scrap = mode.kind === "stationed" && selectedIds.length > 0 ? mode.onScrap : undefined;
    useEffect(() => {
        if (!scrap) return;
        const onScrap = scrap;
        const ids = selectionKey.split(",").map(Number);
        function onKeyDown(event: KeyboardEvent) {
            if (event.key !== "Delete" || isTyping(event)) return;
            // Lang.hx DELETE_FLEET_CONFIRM
            onConfirm({
                title: t("fleet.scrapTitle"),
                text: t("fleet.scrapText", { count: ids.length }),
                onYes: () => {
                    onScrap(ids);
                },
            });
        }
        window.addEventListener("keydown", onKeyDown);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [scrap, selectionKey, onConfirm, t]);

    function selectOnly(unit: UnitInfo) {
        if (!canSelect) return;
        setUnselected(new Set(units.filter((u) => u.id !== unit.id).map((u) => u.id)));
    }

    /** Fleet.hx toggleSelection: Ctrl keeps only this ship, Shift every ship of its type */
    function select(unit: UnitInfo, event: MouseEvent) {
        if (!canSelect) return;
        if (event.ctrlKey || event.metaKey) {
            selectOnly(unit);
        } else if (event.shiftKey) {
            setUnselected(new Set(units.filter((u) => u.type !== unit.type).map((u) => u.id)));
        } else {
            setUnselected((prev) => {
                const next = new Set(prev);
                if (!next.delete(unit.id)) next.add(unit.id);
                return next;
            });
        }
    }

    const foreign = mode.kind === "foreign";
    return (
        <div className={"infoPanel" + (foreign ? " foreign" : "")} id="fleet-info-panel">
            <h1 className="isle-title">
                {onCycle && !foreign && (
                    <button
                        className="fleet-cycle prev"
                        aria-label={t("fleet.previous")}
                        onClick={() => {
                            onCycle(-1);
                        }}
                    />
                )}
                {t("fleet.title")}
                {onCycle && !foreign && (
                    <button
                        className="fleet-cycle next"
                        aria-label={t("fleet.next")}
                        onClick={() => {
                            onCycle(1);
                        }}
                    />
                )}
            </h1>
            <ul className="ship-list">
                {units.map((unit) => (
                    <li key={unit.id}>
                        <ShipIcon
                            unit={unit}
                            selected={!canSelect || !unselected.has(unit.id)}
                            onClick={(event) => {
                                select(unit, event);
                            }}
                            // A change from the original: a double click keeps only this ship, as Ctrl does. It comes
                            // after its two clicks, and Shift still means every ship of the type
                            onDoubleClick={(event) => {
                                if (!event.shiftKey) selectOnly(unit);
                            }}
                        />
                    </li>
                ))}
            </ul>
            {foreign ? (
                <p className="fleet-time foreign-time">
                    {remainingMs === undefined ? "" : formatShortDuration(remainingMs)}
                </p>
            ) : (
                <>
                    <div className="fleet-actions">
                        {mode.kind === "stationed" ? (
                            <>
                                <ActionButton
                                    label={t("fleet.send")}
                                    disabled={selected.length === 0}
                                    onClick={() => {
                                        mode.onSend(selectedIds);
                                    }}
                                />
                                {mode.islandIsFree && hasColonist && (
                                    <ActionButton
                                        label={t("fleet.land")}
                                        onClick={() => {
                                            const colonists = selected.filter(isColonist).map((u) => u.id);
                                            // Lang.hx DROP_FLEET_CONFIRM
                                            onConfirm({
                                                title: t("fleet.landTitle"),
                                                text: t("fleet.landText"),
                                                onYes: () => {
                                                    mode.onDrop(colonists);
                                                },
                                            });
                                        }}
                                    />
                                )}
                            </>
                        ) : (
                            <ActionButton
                                label={t("fleet.back")}
                                disabled={!mode.canCancel}
                                onClick={() => {
                                    // Lang.hx CANCEL_FLEET_CONFIRM
                                    onConfirm({
                                        title: t("fleet.cancelMoveTitle"),
                                        text: t("fleet.cancelMoveText"),
                                        onYes: mode.onCancel,
                                    });
                                }}
                            />
                        )}
                    </div>
                    <MissionBox
                        options={options}
                        hasColonist={hasColonist}
                        remainingMs={mode.kind === "travel" ? remainingMs : undefined}
                        onChange={onOptionsChange}
                    />
                    <PrioritySelector options={options} percents={targetPercents} onChange={onOptionsChange} />
                </>
            )}
        </div>
    );
}
