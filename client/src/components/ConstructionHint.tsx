import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import {
    buildingText,
    buildingEffects,
    constructionName,
    effectiveShipStats,
    getShipDef,
    isBuildingType,
    shipStatusText,
    shipCapacityText,
    type BuildingType,
    type EffectContext,
    type ShipType,
    type Technology,
    type UnitInfo,
} from "@skywar/common";
import { effectTotal, formatAmount, sourceName, stackingText } from "../effects.ts";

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
    waits = [],
    context,
}: {
    type: BuildingType | ShipType;
    technologies: readonly Technology[];
    /** The unit, once built: its own stats and statuses */
    unit?: UnitInfo;
    lacks?: readonly string[];
    /** What it waits for in the yard before it starts */
    waits?: readonly string[];
    /** The island and player a building is for: its hint then gives the amounts it brings there */
    context?: EffectContext;
}) {
    const { t } = useTranslation("client");
    let body;
    if (isBuildingType(type)) {
        body = (
            <>
                <span className="hint-desc">{buildingText(type)?.description}</span>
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
                    {(
                        [
                            // archive/com/Lang.hx SHIP_CAR
                            ["structure", stats.maxLife],
                            ["attack", stats.power],
                            ["armour", stats.armor],
                            ["speed", stats.speed],
                            ["range", stats.range],
                        ] as const
                    ).map(([stat, value]) => (
                        <li key={stat}>
                            {t(`construction.stat.${stat}`)}: <b>{value}</b>
                        </li>
                    ))}
                </ul>
                {stats.capacities.length > 0 && (
                    <span className="hint-capacities">{stats.capacities.map(shipCapacityText).join(", ")}</span>
                )}
                {status.length > 0 && (
                    <span className="hint-lacks">{status.map((s) => shipStatusText(s).name).join(", ")}</span>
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
            {waits.length > 0 && (
                <div className="hint-waits">
                    {t("construction.waits")}
                    <ul>
                        {waits.map((wait) => (
                            <li key={wait}>- {wait}</li>
                        ))}
                    </ul>
                </div>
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
