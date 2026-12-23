/**
 * Units and buildings as a fight sees them (archive/web/src/fight/FullUnit.hx,
 * Resolver.getBuildingArmor).
 */
import {
    BuildingType,
    ShipCapacityType,
    Technology,
    type BuildingDef,
    type FleetAttribute,
    type ShipStats,
} from "@skywar/common";
import type { Player, Unit } from "../../state.ts";
import { unitStats } from "../units.ts";

/** A unit in a fight, with its capacities read once (archive/web/src/fight/FullUnit.hx) */
export interface Fighter {
    /** The unit in the game state: damage is taken from its life */
    unit: Unit;
    ownerId: number;
    isAttacker: boolean;
    stats: ShipStats;
    hasInitiative: boolean;
    hasColonization: boolean;
    hasStealth: boolean;
    hasScout: boolean;
    hasCorrosive: boolean;
    hasPack: boolean;
    hasRepartition: boolean;
    /** Damage dropped on buildings after the fight */
    bomb: number;
    /** Extra damage against ships */
    raid: number;
    /** Attacks per round */
    multi: number;
    /** Percent added to the attacker's target priorities */
    fleetTarget: number;
    damageFactor: number;
}

/**
 * @returns the unit as a fighter, with the stats its owner's technologies give it
 */
export function createFighter(
    owner: Player,
    unit: Unit,
    isAttacker: boolean,
    attributes: readonly FleetAttribute[] = [],
): Fighter {
    const stats = unitStats(owner, unit, attributes);
    const fighter: Fighter = {
        unit,
        ownerId: owner.id,
        isAttacker,
        stats,
        hasInitiative: false,
        hasColonization: false,
        hasStealth: false,
        hasScout: false,
        hasCorrosive: false,
        hasPack: false,
        hasRepartition: false,
        bomb: 0,
        raid: 0,
        multi: 1,
        fleetTarget: 0,
        damageFactor: 1,
    };
    for (const capacity of stats.capacities) {
        switch (capacity.kind) {
            case ShipCapacityType.INITIATIVE:
                fighter.hasInitiative = true;
                break;
            case ShipCapacityType.BOMB:
                fighter.bomb += capacity.n;
                break;
            case ShipCapacityType.RAID:
                fighter.raid = capacity.n;
                break;
            case ShipCapacityType.MULTI:
                fighter.multi = capacity.n;
                break;
            case ShipCapacityType.COLONIZATION:
                fighter.hasColonization = true;
                break;
            case ShipCapacityType.STEALTH:
                fighter.hasStealth = true;
                break;
            case ShipCapacityType.SCOUT:
                fighter.hasScout = true;
                break;
            case ShipCapacityType.CORROSIVE:
                fighter.hasCorrosive = true;
                break;
            case ShipCapacityType.REPARTITION:
                fighter.hasRepartition = true;
                break;
            case ShipCapacityType.PACK:
                fighter.hasPack = true;
                break;
            case ShipCapacityType.FLEET_TARGET:
                fighter.fleetTarget = capacity.n;
                break;
            // Sentinel is not used by the resolver; Regeneration acts every cycle (status.ts);
            // the Giant Turtle's Aura is read from its type, as in Resolver.giantTurtleGivesPack
            case ShipCapacityType.SENTINEL:
            case ShipCapacityType.REGENERATION:
            case ShipCapacityType.AURA:
                break;
        }
    }
    return fighter;
}

/** Armour added to every building by ETHERAL_GATE (archive/com/GamePlay.hx ETHERAL_GATE_BONUS) */
export const ETHERAL_GATE_ARMOR = 1;
/** Armour added to Golems by GRANIT_SKIN (archive/com/GamePlay.hx GRANIT_SKIN_BONUS) */
export const GRANIT_SKIN_ARMOR = 3;

/**
 * @returns the armour of a building for its owner (archive/web/src/fight/Resolver.hx getBuildingArmor)
 */
export function buildingArmor(def: BuildingDef, owner: Player | undefined): number {
    const technologies = owner?.technologies ?? [];
    let armor = def.armor;
    if (def.type === BuildingType.GOLEM && technologies.includes(Technology.GRANIT_SKIN)) armor += GRANIT_SKIN_ARMOR;
    if (technologies.includes(Technology.ETHERAL_GATE)) armor += ETHERAL_GATE_ARMOR;
    return armor;
}
