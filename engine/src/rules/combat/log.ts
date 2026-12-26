/**
 * What a fight records: the summary shown as island news and the full history kept
 * for the fight report (archive/web/src/fight/Logger.hx).
 */
import type {
    AttackSummary,
    BuildingType,
    FightActor,
    FightAssault,
    FightEvent,
    PlacedBuilding,
    ShipType,
} from "@skywar/common";
import type { Fighter } from "./fighter.ts";

export interface FightLog {
    summary: AttackSummary;
    history: FightEvent[];
    /** The volley being recorded */
    assaults: FightAssault[];
    stakes: FightAssault[];
    flowers: FightAssault[];
    /** Destroyed since the last step */
    kills: FightActor[];
}

export function createFightLog(attackerId: number, defenderId: number | null): FightLog {
    return {
        summary: {
            fightId: null,
            attackerId,
            defenderId,
            attackerDamage: 0,
            defenderDamage: 0,
            towerDamage: 0,
            attackerLosses: [],
            defenderLosses: [],
            buildingDamage: 0,
            yardDamage: 0,
            buildingLosses: [],
            populationDamage: 0,
            populationLosses: 0,
        },
        history: [],
        assaults: [],
        stakes: [],
        flowers: [],
        kills: [],
    };
}

export const unitActor = (fighter: Fighter): FightActor => ({ kind: "unit", id: fighter.unit.id });
export const buildingActor = (building: PlacedBuilding): FightActor => ({ kind: "building", id: building.id });
export const POPULATION_ACTOR: FightActor = { kind: "population" };
export const STAKES_ACTOR: FightActor = { kind: "stakes" };

export function logAssault(log: FightLog, source: FightActor, target: FightActor, damage: number) {
    log.assaults.push({ source, target, damage });
}

/** Close the current volley (`Logger.newSalve`) */
export function endVolley(log: FightLog) {
    if (log.assaults.length > 0) {
        log.history.push({ kind: "assault", assaults: log.assaults });
        log.assaults = [];
    }
    if (log.stakes.length > 0) {
        log.history.push({ kind: "stakes", assaults: log.stakes });
        log.stakes = [];
    }
}

/** Close the volley and record what died since the last step (`Logger.clearDeaths`) */
export function endStep(log: FightLog) {
    endVolley(log);
    if (log.kills.length === 0) return;
    log.history.push({ kind: "destroy", actors: log.kills });
    log.kills = [];
}

export function logUnitDestroyed(log: FightLog, fighter: Fighter, type: ShipType) {
    log.kills.push(unitActor(fighter));
    if (fighter.isAttacker) log.summary.attackerLosses.push(type);
    else log.summary.defenderLosses.push(type);
}

export function logBuildingDestroyed(log: FightLog, building: PlacedBuilding, type: BuildingType) {
    log.kills.push(buildingActor(building));
    log.summary.buildingLosses.push(type);
}

/** The Flowers' step comes last in the history, as in `Logger.finalize` */
export function finishLog(log: FightLog) {
    endStep(log);
    if (log.flowers.length > 0) log.history.push({ kind: "flower", assaults: log.flowers });
}
