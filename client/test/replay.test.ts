import { describe, expect, it } from "vitest";
import { BuildingType, ShipType, type FightInfo } from "@skywar/common";
import {
    actorKey,
    eventStart,
    replayEnd,
    replayLayout,
    replayScene,
    replayTimeline,
    shotScale,
    stateAfter,
    STAGE_WIDTH,
} from "../src/fight/replay.ts";
import { smallGrid } from "./fixtures.ts";

function fight(attributes: Partial<FightInfo["attributes"]> = {}): FightInfo {
    return {
        type: "fights",
        id: "1",
        attributes: {
            tick: 3,
            islandId: 0,
            attackerId: 1,
            defenderId: 0,
            units: [
                { id: 1, type: ShipType.DRAKKAR, ownerId: 1, life: 60, maxLife: 60, isAttacker: true },
                { id: 2, type: ShipType.DRAKKAR, ownerId: 1, life: 60, maxLife: 60, isAttacker: true },
                { id: 3, type: ShipType.APICOPTER, ownerId: 0, life: 20, maxLife: 20, isAttacker: false },
            ],
            buildings: [{ id: 9, type: BuildingType.FIELD, x: 12, y: 12, life: 40, maxLife: 40, progress: 1 }],
            history: [
                {
                    kind: "assault",
                    assaults: [
                        { source: { kind: "unit", id: 1 }, target: { kind: "unit", id: 3 }, damage: 15 },
                        { source: { kind: "unit", id: 2 }, target: { kind: "unit", id: 3 }, damage: 15 },
                        { source: { kind: "unit", id: 3 }, target: { kind: "unit", id: 1 }, damage: 4 },
                    ],
                },
                { kind: "destroy", actors: [{ kind: "unit", id: 3 }] },
                {
                    kind: "assault",
                    assaults: [{ source: { kind: "unit", id: 1 }, target: { kind: "building", id: 9 }, damage: 12 }],
                },
            ],
            ...attributes,
        },
    };
}

const actor = (layout: ReturnType<typeof replayLayout>, key: string) => {
    const found = layout.actors.find((a) => a.key === key);
    if (!found) throw new Error(`no actor ${key}`);
    return found;
};

describe("replay layout", () => {
    it("puts the defenders on the left, the attackers on the right, coming from off the screen", () => {
        const layout = replayLayout(fight(), smallGrid());
        const defender = actor(layout, "unit:3");
        const attacker = actor(layout, "unit:1");
        expect(defender.x).toBeLessThan(STAGE_WIDTH / 2);
        expect(defender.startX).toBe(defender.x);
        expect(attacker.x).toBeGreaterThan(STAGE_WIDTH / 2);
        expect(attacker.startX).toBeGreaterThan(STAGE_WIDTH);
    });

    it("draws the island's land and its buildings in the middle", () => {
        const layout = replayLayout(fight(), smallGrid());
        expect(layout.tiles).toHaveLength(9);
        const farm = actor(layout, "building:9");
        // A Field is 2×2: anchored at (12, 12), it covers (12..13, 11..12)
        expect(farm.size).toBe(44);
        const xs = layout.tiles.map((t) => t.x);
        expect(farm.x).toBeCloseTo(Math.min(...xs) + 22 + 22);
        expect(actor(layout, "population").x).toBeCloseTo(STAGE_WIDTH / 2);
    });

    it("moves the island left when nobody defends it", () => {
        const layout = replayLayout(
            fight({ units: fight().attributes.units.filter((u) => u.isAttacker) }),
            smallGrid(),
        );
        expect(actor(layout, "population").x).toBeCloseTo(STAGE_WIDTH * 0.3);
    });
});

describe("replay state", () => {
    it("follows the history step by step", () => {
        const f = fight();
        const layout = replayLayout(f, smallGrid());
        expect(stateAfter(f, layout, 0).life.get("unit:3")).toBe(20);
        const afterVolley = stateAfter(f, layout, 1);
        expect(afterVolley.life.get("unit:3")).toBe(0);
        expect(afterVolley.life.get("unit:1")).toBe(56);
        expect(afterVolley.destroyed.size).toBe(0);
        const end = stateAfter(f, layout, 3);
        expect([...end.destroyed]).toEqual(["unit:3"]);
        expect(end.life.get("building:9")).toBe(28);
    });

    it("names actors by kind and id", () => {
        expect(actorKey({ kind: "unit", id: 4 })).toBe("unit:4");
        expect(actorKey({ kind: "population" })).toBe("population");
    });

    it("sizes shots by their damage", () => {
        expect(shotScale(1)).toBe(30);
        expect(shotScale(10)).toBe(100);
        expect(shotScale(150)).toBe(400);
    });
});

describe("replay timeline", () => {
    const f = fight();
    const layout = replayLayout(f, smallGrid());
    const timeline = replayTimeline(f, layout);

    it("plays the intro, the arrival, every event, then the departure", () => {
        expect(timeline.map((s) => s.kind)).toEqual([
            "intro",
            "arrive",
            "event",
            "event",
            "event",
            "linger",
            "leave",
            "outro",
        ]);
        timeline.slice(1).forEach((s, i) => {
            expect(s.start).toBe(timeline[i]!.end);
        });
    });

    it("shows the attackers off the screen at first and in place once they have arrived", () => {
        const start = replayScene(f, layout, timeline, 0);
        expect(start.alpha).toBe(0);
        expect(start.actors.find((v) => v.actor.key === "unit:1")!.x).toBeGreaterThan(STAGE_WIDTH);
        const first = replayScene(f, layout, timeline, eventStart(timeline, 0));
        const attacker = first.actors.find((v) => v.actor.key === "unit:1")!;
        expect(attacker.x).toBe(attacker.actor.x);
        expect(first.step).toBe(1);
    });

    it("fires the shots of a volley and takes the damage when they land", () => {
        const start = eventStart(timeline, 0);
        expect(replayScene(f, layout, timeline, start + 10).shots.length).toBeGreaterThan(0);
        const landed = replayScene(f, layout, timeline, eventStart(timeline, 1) - 1);
        expect(landed.shots).toHaveLength(0);
        expect(landed.actors.find((v) => v.actor.key === "unit:3")!.life).toBe(0);
    });

    it("removes what was destroyed, and ends with every event over", () => {
        const after = replayScene(f, layout, timeline, eventStart(timeline, 2));
        expect(after.actors.some((v) => v.actor.key === "unit:3")).toBe(false);
        const end = replayScene(f, layout, timeline, eventStart(timeline, 3));
        expect(end.step).toBe(3);
        expect(end.actors.find((v) => v.actor.key === "building:9")!.life).toBe(28);
        expect(replayScene(f, layout, timeline, replayEnd(timeline) - 1).alpha).toBeLessThan(0.1);
    });
});
