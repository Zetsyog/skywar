import { describe, expect, it } from "vitest";
import {
    FleetAttribute,
    ShipCapacityType,
    ShipType,
    Technology,
    effectiveShipStats,
    getShipDef,
    hasCapacity,
    type ShipDef,
    type ShipStats,
} from "../src/index.ts";

const S = ShipType;
const T = Technology;
const Cap = ShipCapacityType;

/** A table entry for any type: Race1 ships have none yet, so borrow the Apicopter's numbers */
function defOf(type: ShipType): ShipDef {
    const apicopter = getShipDef(S.APICOPTER)!;
    return getShipDef(type) ?? { ...apicopter, type, capacities: [] };
}

function delta(type: ShipType, technologies: Technology[], attributes: FleetAttribute[] = []) {
    const base = effectiveShipStats(defOf(type), []);
    const stats = effectiveShipStats(defOf(type), technologies, attributes);
    return {
        maxLife: stats.maxLife - base.maxLife,
        power: stats.power - base.power,
        armor: stats.armor - base.armor,
        speed: stats.speed - base.speed,
        range: stats.range - base.range,
        added: stats.capacities.slice(base.capacities.length),
    };
}

const none: ReturnType<typeof delta> = { maxLife: 0, power: 0, armor: 0, speed: 0, range: 0, added: [] };

describe("effectiveShipStats", () => {
    it("gives the table stats without technology", () => {
        const def = getShipDef(S.DRAKKAR)!;
        expect(effectiveShipStats(def, [])).toEqual<ShipStats>({
            maxLife: 60,
            power: 15,
            armor: 1,
            speed: 100,
            range: 400,
            capacities: [],
        });
    });

    it("does not change the table entry", () => {
        const def = getShipDef(S.ATLAS)!;
        effectiveShipStats(def, [T.NAPALMIEL]);
        expect(def.capacities).toEqual([{ kind: Cap.MULTI, n: 10 }]);
    });

    it.each<[Technology, ShipType, Partial<typeof none>]>([
        [T.PARACHUTE, S.APICOPTER, { added: [{ kind: Cap.COLONIZATION, n: 0 }] }],
        [T.FORTIFIED_CLOTH, S.BALLOON, { armor: 1 }],
        [T.SHIELDS, S.DRAKKAR, { maxLife: 30, armor: 1 }],
        [T.FLEXIBLE_PISTON, S.CONDOR, { speed: 100 }],
        [T.HELICE, S.APICOPTER, { speed: 100 }],
        [T.HELICE, S.DRAKKAR, { speed: 20 }],
        [T.STRETCH_SAIL, S.DRAKKAR, { speed: 100 }],
        [T.LENS, S.MIRE, { power: 20, added: [{ kind: Cap.REPARTITION, n: 0 }] }],
        [T.MARTIAL_LAW, S.GAIA, { power: 2 }],
        [T.ACIETHER, S.GHOST, { armor: 3 }],
        [T.VARNISH, S.GAIA, {}],
        [T.NAPALMIEL, S.ATLAS, { added: [{ kind: Cap.BOMB, n: 50 }] }],
        [T.ASTRONOMY, S.HARPIE, { range: 100 }],
        [T.CUBIC_FUSION, S.MIRE, { speed: 100 }],
        [T.MISSILE, S.CONDOR, { power: 5 }],
        [T.DIVINE_HARPOON, S.APICOPTER, { power: 3 }],
        [T.TRANSLUCID_PAPER, S.FISH, { added: [{ kind: Cap.STEALTH, n: 0 }] }],
        [T.RAZOR_FIN, S.FISH, { power: 3 }],
        [T.PILON, S.HOPLITE, { added: [{ kind: Cap.BOMB, n: 20 }] }],
        [T.ETHERAL_FIST, S.GOLIATH, { power: 10 }],
        [T.FIRE_BREATH, S.DRAGON, { added: [{ kind: Cap.REPARTITION, n: 0 }] }],
        [T.POROUS_MARBLE, S.HOPLITE, { speed: 100, maxLife: -15 }],
        [T.GRANIT_SKIN, S.GOLIATH, { armor: 3 }],
        [T.STEROID_OAT, S.SQUID, { maxLife: 20 }],
        [T.MARTIAL_ART, S.SKYWALKER, { power: 3 }],
        [T.TELESCOPIC_SPEAR, S.HIPPOCAMP, { added: [{ kind: Cap.INITIATIVE, n: 0 }] }],
        [T.HARE_POTION, S.SNAIL, { speed: 100 }],
        [T.POISON_CLAWS, S.TURTLE, { power: 5, added: [{ kind: Cap.CORROSIVE, n: 0 }] }],
        [T.FLEXIBLE_CUIRASS, S.HIPPOCAMP, { armor: 2 }],
        [T.ARCADIE_FLAME, S.DRAGON, { power: 1 }],
    ])("applies %s to a %s", (technology, type, expected) => {
        expect(delta(type, [technology])).toEqual({ ...none, ...expected });
    });

    it.each<[Technology, ShipType]>([
        [T.PARACHUTE, S.DRAKKAR],
        [T.SHIELDS, S.APICOPTER],
        [T.LENS, S.ATLAS],
        [T.POISON_CLAWS, S.HOPLITE],
        [T.POROUS_MARBLE, S.TURTLE],
        [T.ETHERAL_PROPULSION, S.GHOST],
        [T.GEOLOGY, S.APICOPTER],
    ])("leaves a %s ship unchanged by %s", (technology, type) => {
        expect(delta(type, [technology])).toEqual(none);
    });

    it("adds up several technologies", () => {
        expect(delta(S.APICOPTER, [T.HELICE, T.ASTRONOMY, T.MARTIAL_LAW])).toEqual({
            ...none,
            speed: 100,
            range: 100,
            power: 2,
        });
    });

    it("makes launched Hoplites and Goliaths faster and longer-ranged", () => {
        expect(delta(S.HOPLITE, [], [FleetAttribute.LAUNCHED])).toEqual({ ...none, speed: 100, range: 200 });
        expect(delta(S.APICOPTER, [], [FleetAttribute.LAUNCHED])).toEqual(none);
    });

    it("doubles the power of Golemissary Goliaths", () => {
        const base = effectiveShipStats(defOf(S.GOLIATH), [T.ETHERAL_FIST]);
        const stats = effectiveShipStats(defOf(S.GOLIATH), [T.ETHERAL_FIST], [FleetAttribute.GOLEMISSARY]);
        expect(stats.power).toBe(base.power * 2);
        expect(delta(S.FISH, [], [FleetAttribute.GOLEMISSARY])).toEqual(none);
    });
});

describe("hasCapacity", () => {
    it("tells whether a ship has a capacity", () => {
        const balloon = effectiveShipStats(getShipDef(S.BALLOON)!, []);
        expect(hasCapacity(balloon, Cap.COLONIZATION)).toBe(true);
        expect(hasCapacity(balloon, Cap.STEALTH)).toBe(false);
    });
});
