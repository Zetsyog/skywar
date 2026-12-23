/**
 * What clients see of a fight: its full history. The summary is AttackSummary in data.ts.
 */
import type { ResourceObject } from "ts-json-api";
import type { BuildingType, ShipType } from "./data.ts";

/**
 * Who does or takes damage in a fight. Buildings are named by their PlacedBuilding id.
 */
export type FightActor =
    | { kind: "unit"; id: number }
    | { kind: "building"; id: number }
    | { kind: "population" }
    /** The STAKES technology */
    | { kind: "stakes" };

/** One attack in a fight (`DataAssault`). `damage` is before the target's life caps it. */
export interface FightAssault {
    source: FightActor;
    target: FightActor;
    damage: number;
}

/**
 * A step of a fight (`_FightEvent` in archive/com/Datas.hx): a volley of attacks, Flowers giving
 * Parasite, stakes, or what was destroyed since the last step
 */
export type FightEvent =
    | { kind: "assault"; assaults: FightAssault[] }
    | { kind: "flower"; assaults: FightAssault[] }
    | { kind: "stakes"; assaults: FightAssault[] }
    | { kind: "destroy"; actors: FightActor[] };

/** A unit as it was when a fight started */
export interface FightUnit {
    id: number;
    type: ShipType;
    ownerId: number;
    life: number;
    maxLife: number;
    isAttacker: boolean;
}

/** A building as it was when a fight started */
export interface FightBuilding {
    id: number;
    type: BuildingType;
    x: number;
    y: number;
    life: number;
    maxLife: number;
    progress: number;
}

/**
 * The full history of a fight (`DataFight` in archive/com/Datas.hx), for the fight report
 */
export interface FightInfo extends ResourceObject {
    type: "fights";
    id: string;
    attributes: {
        tick: number;
        islandId: number;
        attackerId: number;
        defenderId: number | null;
        units: FightUnit[];
        buildings: FightBuilding[];
        history: FightEvent[];
    };
}
