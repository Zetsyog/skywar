import {
    BUILDING_TEXTS,
    constructionName,
    effectiveShipStats,
    getShipDef,
    isBuildingType,
    SHIP_STATUS_TEXTS,
    shipCapacityText,
    type BuildingType,
    type ShipType,
    type Technology,
    type UnitInfo,
} from "@skywar/common";

/** archive/com/Lang.hx SHIP_CAR */
const STAT_NAMES = ["Structure", "Attack", "Armour", "Speed", "Range"] as const;

/**
 * Hint of a building or a ship: its name and what it does, and in red why it cannot be built
 * (archive/client/jeu/src/inter/pan/ConstructBuilding.hx and ConstructShip.hx, Lang.hx getShipDesc).
 * A ship shows its stats with the owner's technologies, or those of the unit when it is built.
 */
export function ConstructionHint({
    type,
    technologies,
    unit,
    lacks = [],
}: {
    type: BuildingType | ShipType;
    technologies: readonly Technology[];
    /** The unit, once built: its own stats and statuses */
    unit?: UnitInfo;
    lacks?: readonly string[];
}) {
    let body;
    if (isBuildingType(type)) {
        body = <span className="hint-desc">{BUILDING_TEXTS[type]?.description}</span>;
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
