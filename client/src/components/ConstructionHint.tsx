import { Fragment } from "react";
import {
    BUILDING_TEXTS,
    buildingEffects,
    constructionName,
    effectiveShipStats,
    getShipDef,
    isBuildingType,
    SHIP_STATUS_TEXTS,
    shipCapacityText,
    type BuildingType,
    type EffectContext,
    type ShipType,
    type Technology,
    type UnitInfo,
} from "@skywar/common";
import { effectTotal, formatAmount, sourceName, stackingText } from "../effects.ts";

/** archive/com/Lang.hx SHIP_CAR */
const STAT_NAMES = ["Structure", "Attack", "Armour", "Speed", "Range"] as const;

/**
 * Hint of a building or a ship: its name and what it does, and in red why it cannot be built
 * (archive/client/jeu/src/inter/pan/ConstructBuilding.hx and ConstructShip.hx, Lang.hx getShipDesc).
 * A ship shows its stats with the owner's technologies, or those of the unit when it is built. A building, given
 * where it is, shows what it brings there: each amount, then where it comes from, a source not there yet greyed.
 */
export function ConstructionHint({
    type,
    technologies,
    unit,
    lacks = [],
    context,
}: {
    type: BuildingType | ShipType;
    technologies: readonly Technology[];
    /** The unit, once built: its own stats and statuses */
    unit?: UnitInfo;
    lacks?: readonly string[];
    /** The island and player a building is for: its hint then gives the amounts it brings there */
    context?: EffectContext;
}) {
    let body;
    if (isBuildingType(type)) {
        body = (
            <>
                <span className="hint-desc">{BUILDING_TEXTS[type]?.description}</span>
                {context && <BuildingEffects type={type} context={context} />}
            </>
        );
    } else {
        const def = getShipDef(type);
        const stats = unit ?? (def && effectiveShipStats(def, technologies));
        const status = unit?.status ?? [];
        body = stats && (
            <>
                <ul className="hint-stats">
                    {[stats.maxLife, stats.power, stats.armor, stats.speed, stats.range].map((value, i) => (
                        <li key={STAT_NAMES[i]}>
                            {STAT_NAMES[i]}: <b>{value}</b>
                        </li>
                    ))}
                </ul>
                {stats.capacities.length > 0 && (
                    <span className="hint-capacities">{stats.capacities.map(shipCapacityText).join(", ")}</span>
                )}
                {status.length > 0 && (
                    <span className="hint-lacks">{status.map((s) => SHIP_STATUS_TEXTS[s].name).join(", ")}</span>
                )}
            </>
        );
    }
    return (
        <>
            <strong className="hint-name">{constructionName(type)}</strong>
            {body}
            {lacks.length > 0 && (
                <ul className="hint-lacks">
                    {lacks.map((lack) => (
                        <li key={lack}>- {lack}</li>
                    ))}
                </ul>
            )}
        </>
    );
}

/** "+6 food (base 2, Windmill +2, Fertilizer +2, Tractor +4)", one line per stat, then how it stacks */
function BuildingEffects({ type, context }: { type: BuildingType; context: EffectContext }) {
    const effects = buildingEffects(type, context);
    if (effects.length === 0) return null;
    return (
        <ul className="hint-effects">
            {effects.map((effect, index) => {
                const stacking = stackingText(effect, type, context);
                return (
                    <li key={index.toString()}>
                        <b>{effectTotal(effect)}</b>
                        {(effect.parts.length > 1 || !effect.parts.every((p) => p.source.kind === "base")) && (
                            <>
                                {" ("}
                                {effect.parts.map((part, i) => (
                                    <Fragment key={i.toString()}>
                                        {i > 0 && ", "}
                                        <span className={part.active ? undefined : "inactive"}>
                                            {sourceName(part.source)} {formatAmount(effect.stat, part.amount)}
                                        </span>
                                    </Fragment>
                                ))}
                                {")"}
                            </>
                        )}
                        {stacking && <span className="hint-stacking"> {stacking}</span>}
                    </li>
                );
            })}
        </ul>
    );
}
