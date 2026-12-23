/**
 * Ship stats as they are in play: the table values changed by the owner's
 * technologies and by the fleet's attributes. Units do not store them, so a
 * new technology applies at once to every unit.
 */
import { FleetAttribute, ShipCapacityType, ShipStatus, ShipType, Technology, type ShipCapacity } from "../data.ts";
import type { ShipDef } from "./types.ts";

/** archive/com/ShipLogic.hx */
export const SHIELD_DRAKKAR_LIFE = 30;
export const STEROID_OAT_LIFE = 20;
export const POROUS_MARBLE_LIFE_DEC = 15;
/** archive/com/GamePlay.hx */
export const MISSILE_BONUS = 5;
export const DIVINE_HARPOON_BONUS = 3;
export const ETHERAL_FIST_BONUS = 10;
export const GRANIT_SKIN_BONUS = 3;
/**
 * Extra life given by VARNISH. `GamePlay.TEC_VARNISH_BONUS` is used by ShipLogic but
 * not defined in the archive.
 * TODO(phase-5): choose the VARNISH bonus
 */
export const VARNISH_LIFE = 0;
/** Speed and range a Golem launcher gives to Hoplites and Goliaths (archive/com/Tools.hx getShipCaracs) */
export const LAUNCHED_SPEED = 100;
export const LAUNCHED_RANGE = 200;

export interface ShipStats {
    maxLife: number;
    power: number;
    armor: number;
    speed: number;
    range: number;
    capacities: ShipCapacity[];
}

const S = ShipType;

function capacity(kind: ShipCapacityType, n = 0): ShipCapacity {
    return { kind, n };
}

type TechnologyEffect = (stats: ShipStats, type: ShipType) => void;

/** A technology that changes only these ship types */
function forTypes(types: readonly ShipType[], effect: (stats: ShipStats) => void): TechnologyEffect {
    return (stats, type) => {
        if (types.includes(type)) effect(stats);
    };
}

const T = Technology;
const Cap = ShipCapacityType;

/** What each technology changes on ships (archive/com/ShipLogic.hx applyUserTechnos) */
const TECHNOLOGY_EFFECTS: Partial<Record<Technology, TechnologyEffect>> = {
    // RACE0
    [T.PARACHUTE]: forTypes([S.APICOPTER], (s) => s.capacities.push(capacity(Cap.COLONIZATION))),
    [T.FORTIFIED_CLOTH]: forTypes([S.BALLOON, S.BOMBER, S.MIRE, S.ATLAS], (s) => (s.armor += 1)),
    [T.SHIELDS]: forTypes([S.DRAKKAR], (s) => {
        s.maxLife += SHIELD_DRAKKAR_LIFE;
        s.armor += 1;
    }),
    [T.FLEXIBLE_PISTON]: forTypes([S.CONDOR, S.HARPIE, S.GAIA], (s) => (s.speed += 100)),
    [T.HELICE]: (s, type) => {
        s.speed += type === S.APICOPTER ? 100 : 20;
    },
    [T.STRETCH_SAIL]: forTypes([S.DRAKKAR], (s) => (s.speed += 100)),
    [T.LENS]: forTypes([S.MIRE], (s) => {
        s.power += 20;
        s.capacities.push(capacity(Cap.REPARTITION));
    }),
    [T.MARTIAL_LAW]: (s) => (s.power += 2),
    [T.ACIETHER]: forTypes([S.CONDOR, S.GAIA, S.GHOST], (s) => (s.armor += 3)),
    [T.VARNISH]: (s) => (s.maxLife += VARNISH_LIFE),
    [T.NAPALMIEL]: forTypes([S.ATLAS], (s) => s.capacities.push(capacity(Cap.BOMB, 50))),
    [T.ASTRONOMY]: forTypes([S.APICOPTER, S.DRAKKAR, S.BALLOON, S.BOMBER, S.HARPIE], (s) => (s.range += 100)),
    [T.CUBIC_FUSION]: forTypes([S.MIRE, S.ATLAS], (s) => (s.speed += 100)),
    [T.MISSILE]: forTypes([S.GHOST, S.CONDOR], (s) => (s.power += MISSILE_BONUS)),
    [T.DIVINE_HARPOON]: forTypes([S.APICOPTER, S.DRAKKAR], (s) => (s.power += DIVINE_HARPOON_BONUS)),
    // RACE1
    [T.TRANSLUCID_PAPER]: forTypes([S.FISH], (s) => s.capacities.push(capacity(Cap.STEALTH))),
    [T.RAZOR_FIN]: forTypes([S.FISH], (s) => (s.power += 3)),
    [T.PILON]: forTypes([S.HOPLITE], (s) => s.capacities.push(capacity(Cap.BOMB, 20))),
    [T.ETHERAL_FIST]: forTypes([S.HOPLITE, S.GOLIATH], (s) => (s.power += ETHERAL_FIST_BONUS)),
    [T.FIRE_BREATH]: forTypes([S.DRAGON], (s) => s.capacities.push(capacity(Cap.REPARTITION))),
    [T.POROUS_MARBLE]: forTypes([S.HOPLITE, S.GOLIATH], (s) => {
        s.speed += 100;
        s.maxLife -= POROUS_MARBLE_LIFE_DEC;
    }),
    [T.GRANIT_SKIN]: forTypes([S.HOPLITE, S.GOLIATH], (s) => (s.armor += GRANIT_SKIN_BONUS)),
    [T.STEROID_OAT]: forTypes(
        [S.TURTLE, S.HIPPOCAMP, S.SNAIL, S.GIANT_TURTLE, S.SQUID],
        (s) => (s.maxLife += STEROID_OAT_LIFE),
    ),
    [T.MARTIAL_ART]: forTypes([S.HIPPOCAMP, S.SKYWALKER], (s) => (s.power += 3)),
    [T.TELESCOPIC_SPEAR]: forTypes([S.HIPPOCAMP], (s) => s.capacities.push(capacity(Cap.INITIATIVE))),
    [T.HARE_POTION]: forTypes([S.TURTLE, S.GIANT_TURTLE, S.HIPPOCAMP, S.SNAIL], (s) => (s.speed += 100)),
    // The comment in Datas.hx says 6 power, the code adds 5
    [T.POISON_CLAWS]: forTypes([S.TURTLE], (s) => {
        s.power += 5;
        s.capacities.push(capacity(Cap.CORROSIVE));
    }),
    [T.FLEXIBLE_CUIRASS]: forTypes([S.SNAIL, S.SQUID, S.HIPPOCAMP], (s) => (s.armor += 2)),
    [T.ARCADIE_FLAME]: (s) => (s.power += 1),
};

/**
 * Apply one fleet attribute (archive/com/Tools.hx getShipCaracs). GOLEMISSARY doubles
 * the power only; the original also re-adds Raid and Bomb, which changes nothing.
 */
function applyAttribute(stats: ShipStats, type: ShipType, attribute: FleetAttribute) {
    if (type !== S.HOPLITE && type !== S.GOLIATH) return;
    switch (attribute) {
        case FleetAttribute.GOLEMISSARY:
            stats.power *= 2;
            break;
        case FleetAttribute.LAUNCHED:
            stats.speed += LAUNCHED_SPEED;
            stats.range += LAUNCHED_RANGE;
            break;
    }
}

/**
 * @returns the stats of a ship for an owner with these technologies, in a fleet with
 * these attributes (archive/com/Tools.hx getShipCaracs). The Golem launcher's island
 * attribute is applied when the fleet leaves, as FleetAttribute.LAUNCHED.
 */
export function effectiveShipStats(
    def: ShipDef,
    technologies: readonly Technology[],
    attributes: readonly FleetAttribute[] = [],
): ShipStats {
    const stats: ShipStats = {
        maxLife: def.life,
        power: def.power,
        armor: def.armor,
        speed: def.speed,
        range: def.range,
        capacities: def.capacities.map((c) => ({ ...c })),
    };
    for (const technology of technologies) TECHNOLOGY_EFFECTS[technology]?.(stats, def.type);
    for (const attribute of attributes) applyAttribute(stats, def.type, attribute);
    return stats;
}

/**
 * @returns whether the stats include this capacity
 */
export function hasCapacity(stats: ShipStats, kind: ShipCapacityType): boolean {
    return stats.capacities.some((c) => c.kind === kind);
}

/** Speed multiplier towards one's own island with a Watch tower (archive/com/GamePlay.hx WATCH_TOWER_COEF) */
export const WATCH_TOWER_COEF = 1.3;

/** What the fleet rules need to know about a unit: its type, statuses and effective speed and range */
export interface FleetMember {
    type: ShipType;
    status: readonly ShipStatus[];
    speed: number;
    range: number;
}

/** Ships that WINCH lets keep up with the best ship of their fleet */
const WINCHED: readonly ShipType[] = [S.BALLOON, S.BOMBER];

/** @returns the best value of the fleet for WINCHED ships when the owner has WINCH, otherwise the unit's own */
function withWinch(
    units: readonly FleetMember[],
    technologies: readonly Technology[],
    value: (unit: FleetMember) => number,
): number[] {
    const hasWinch = technologies.includes(Technology.WINCH);
    const fleetBest = Math.max(0, ...units.map(value));
    return units.map((unit) => (hasWinch && WINCHED.includes(unit.type) ? fleetBest : value(unit)));
}

/**
 * @returns how far the fleet can fly: its shortest range, 0 for no unit.
 * With WINCH, Balloons and Bombers have the best range of the fleet
 * (archive/client/jeu/src/inter/pan/Fleet.hx getRanges).
 */
export function fleetRange(units: readonly FleetMember[], technologies: readonly Technology[]): number {
    if (units.length === 0) return 0;
    const range = (u: FleetMember) => u.range;
    return Math.min(...withWinch(units, technologies, range));
}

/**
 * @returns the fleet's speed: the speed of its slowest unit, 0 for no unit. Parasite
 * halves a unit's speed. With WINCH, Balloons and Bombers have the best speed of the
 * fleet (archive/client/jeu/src/inter/pan/Fleet.hx getSpeeds).
 */
export function fleetSpeed(units: readonly FleetMember[], technologies: readonly Technology[]): number {
    if (units.length === 0) return 0;
    const speed = (u: FleetMember) => (u.status.includes(ShipStatus.PARASITE) ? Math.round(u.speed / 2) : u.speed);
    return Math.min(...withWinch(units, technologies, speed));
}

/**
 * @returns the speed of a fleet towards an island: faster towards one's own island with
 * a Watch tower (archive/client/jeu/src/inter/Map.hx rollOverMove)
 */
export function arrivalSpeed(speed: number, toOwnWatchTower: boolean): number {
    return toOwnWatchTower ? Math.floor(speed * WATCH_TOWER_COEF) : speed;
}

/**
 * @returns the length of a travel in ticks, at least 1 (archive/com/Tools.hx getTravelTime).
 * `ticksPerUnit` is the ticks to fly one distance unit at speed 1: a cycle in ticks
 * times TRAVEL_TIME_RATIO, given by the server.
 */
export function travelDuration(distance: number, speed: number, ticksPerUnit: number): number {
    if (speed <= 0) throw new Error("a fleet without speed cannot travel");
    return Math.max(1, Math.round((distance / speed) * ticksPerUnit));
}

/**
 * @returns the distance between two points of the world map
 */
export function mapDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
    return Math.hypot(b.x - a.x, b.y - a.y);
}
