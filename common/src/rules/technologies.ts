/**
 * Technologies: their race, research time and price tier, from archive/com/GamePlay.hx getTechno.
 * What they do is spread over the rules that use them (docs/ROADMAP.md, Technologies).
 */
import { Race, Technology } from "../data.ts";

/**
 * Price tiers (`GamePlay.FREE`, `TP_1` to `TP_4`). What they were paid with is not in the
 * archive, so the price is not used: every technology costs only its research time.
 */
export enum TechnologyPrice {
    FREE = 0,
    TIER_1 = 3,
    TIER_2 = 10,
    TIER_3 = 30,
    TIER_4 = 100,
}

export interface TechnologyDef {
    readonly type: Technology;
    readonly race: Race;
    /** Research time in time units, before TIME_FACTOR, SEARCH_TIME_RATIO and the research rate */
    readonly time: number;
    readonly price: TechnologyPrice;
}

const T = Technology;
const P = TechnologyPrice;

function race0(type: Technology, time: number, price: TechnologyPrice): TechnologyDef {
    return { type, race: Race.RACE0, time, price };
}

function race1(type: Technology, time: number, price: TechnologyPrice): TechnologyDef {
    return { type, race: Race.RACE1, time, price };
}

/** In research screen order: by race, then by time as in GamePlay.getTechno */
const DEFS: readonly TechnologyDef[] = [
    // RACE0
    race0(T.HELICE, 240, P.TIER_1),
    race0(T.FORTIFIED_CLOTH, 240, P.TIER_2),
    race0(T.MILITARY_SERVICE, 240, P.FREE),
    race0(T.DIVINE_HARPOON, 240, P.TIER_2),
    race0(T.PARACHUTE, 360, P.TIER_1),
    race0(T.SHIELDS, 360, P.FREE),
    race0(T.VRILLE, 360, P.TIER_2),
    race0(T.STRETCH_SAIL, 360, P.TIER_1),
    race0(T.WINCH, 360, P.TIER_4),
    race0(T.CANON_POWDER, 360, P.FREE),
    race0(T.INVASION, 360, P.TIER_2),
    race0(T.MISSILE_STRAWMAN, 360, P.TIER_2),
    race0(T.ROYAL_CHIMNEY, 540, P.FREE),
    race0(T.PILLAGE, 540, P.TIER_3),
    race0(T.GEOLOGY, 720, P.TIER_1),
    race0(T.ASTRONOMY, 720, P.TIER_2),
    race0(T.ETHERODUC, 720, P.FREE),
    race0(T.FLEXIBLE_PISTON, 720, P.TIER_2),
    race0(T.SEWING_MACHINE, 720, P.TIER_2),
    race0(T.FERTILIZER, 720, P.FREE),
    race0(T.BOMBING_TACTIC, 720, P.TIER_3),
    race0(T.COMMUNICATION, 720, P.FREE),
    race0(T.MARTIAL_LAW, 720, P.TIER_3),
    race0(T.ESCORT, 720, P.TIER_2),
    race0(T.LENS, 1120, P.FREE),
    race0(T.RESTORE, 1120, P.TIER_2),
    race0(T.MISSILE, 1200, P.TIER_2),
    race0(T.ACIETHER, 1200, P.TIER_3),
    race0(T.NAPALMIEL, 1400, P.FREE),
    race0(T.TRACTOR, 1680, P.TIER_2),
    race0(T.ETHERAL_PROPULSION, 1760, P.TIER_1),
    race0(T.VARNISH, 1800, P.FREE),
    race0(T.CUBIC_FUSION, 2200, P.TIER_3),
    // RACE1
    race1(T.DANGREN_HERITAGE, 240, P.FREE),
    race1(T.FOSSIL_SEED, 240, P.FREE),
    race1(T.ETHERAL_GATE, 240, P.TIER_2),
    race1(T.CONCLAVE_AID, 360, P.TIER_2),
    race1(T.GRAVEYARD, 360, P.TIER_4),
    race1(T.MARTIAL_ART, 360, P.FREE),
    race1(T.LEVITATION, 360, P.TIER_2),
    race1(T.PILON, 360, P.FREE),
    race1(T.STAKES, 540, P.TIER_1),
    race1(T.TRANSLUCID_PAPER, 540, P.TIER_2),
    race1(T.ZORETH_STONE, 540, P.TIER_1),
    race1(T.GRANIT_SKIN, 540, P.TIER_1),
    race1(T.RECYCLE, 540, P.FREE),
    race1(T.HARE_POTION, 540, P.TIER_1),
    race1(T.POROUS_MARBLE, 540, P.TIER_3),
    race1(T.GOLEMISSARY, 540, P.TIER_2),
    race1(T.ARCADIE_FLAME, 540, P.TIER_2),
    race1(T.RAZOR_FIN, 720, P.FREE),
    race1(T.ETHERAL_FIST, 720, P.FREE),
    race1(T.BREEDING, 720, P.TIER_2),
    race1(T.TELESCOPIC_SPEAR, 720, P.FREE),
    race1(T.DRAGONFLY_TROWEL, 720, P.FREE),
    race1(T.STERILIZING_BATH, 720, P.TIER_2),
    race1(T.FLEXIBLE_CUIRASS, 720, P.TIER_2),
    race1(T.POISON_CLAWS, 1080, P.TIER_2),
    race1(T.ADV_SCULPTOR, 1200, P.TIER_2),
    race1(T.LASER_FIREFLY, 1200, P.FREE),
    race1(T.STEROID_OAT, 1400, P.TIER_1),
    race1(T.ETHERUPTION, 1760, P.FREE),
    race1(T.HORN_OF_PLENTY, 1760, P.TIER_4),
    race1(T.DRYAD, 1800, P.TIER_1),
    race1(T.FIRE_BREATH, 2400, P.TIER_3),
];

export const TECHNOLOGIES: readonly TechnologyDef[] = DEFS;

const BY_TYPE: ReadonlyMap<Technology, TechnologyDef> = new Map(DEFS.map((def) => [def.type, def]));

/**
 * @returns the table entry of a technology
 */
export function getTechnologyDef(type: Technology): TechnologyDef | undefined {
    return BY_TYPE.get(type);
}

/**
 * @returns whether a researched technology can be switched off (archive/com/GamePlay.hx canBeDisabled)
 */
export function canBeDisabled(type: Technology): boolean {
    return type === Technology.ESCORT;
}

/** Saved research orders per race (archive/client/jeu/src/inter/mod/Tec.hx MODEL_MAX) */
export const MAX_RESEARCH_MODELS = 12;

/**
 * @returns how many ticks a research of this table time takes (inferred), at least 1
 * @param ticksPerTime ticks per unit of table time (TIME_FACTOR × SEARCH_TIME_RATIO)
 * @param rate the player's research rate, below 1 when faster
 */
export function researchTicks(time: number, ticksPerTime: number, rate: number): number {
    return Math.max(1, Math.round(time * ticksPerTime * rate));
}
