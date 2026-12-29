import { describe, expect, it } from "vitest";
import { BuildingType, ShipType, type FightInfo } from "@skywar/common";
import {
    actorKey,
    eventStart,
    EXPLOSION_FRAMES,
    replayEnd,
    replayExplosions,
    replayLayout,
    replayScene,
    replayTimeline,
    shotScale,
    type ReplayScene,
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
    const explosions = replayExplosions(f, layout, timeline);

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
        const start = replayScene(f, layout, timeline, explosions, 0);
        expect(start.alpha).toBe(0);
        expect(start.actors.find((v) => v.actor.key === "unit:1")!.x).toBeGreaterThan(STAGE_WIDTH);
        const first = replayScene(f, layout, timeline, explosions, eventStart(timeline, 0));
        const attacker = first.actors.find((v) => v.actor.key === "unit:1")!;
        expect(attacker.x).toBe(attacker.actor.x);
        expect(first.step).toBe(1);
    });

    it("fires the shots of a volley and takes the damage when they land", () => {
        const start = eventStart(timeline, 0);
        expect(replayScene(f, layout, timeline, explosions, start + 10).shots.length).toBeGreaterThan(0);
        const landed = replayScene(f, layout, timeline, explosions, eventStart(timeline, 1) - 1);
        expect(landed.shots).toHaveLength(0);
        expect(landed.actors.find((v) => v.actor.key === "unit:3")!.life).toBe(0);
    });

    it("removes what was destroyed, and ends with every event over", () => {
        const after = replayScene(f, layout, timeline, explosions, eventStart(timeline, 2));
        expect(after.actors.some((v) => v.actor.key === "unit:3")).toBe(false);
        const end = replayScene(f, layout, timeline, explosions, eventStart(timeline, 3));
        expect(end.step).toBe(3);
        expect(end.actors.find((v) => v.actor.key === "building:9")!.life).toBe(28);
        expect(replayScene(f, layout, timeline, explosions, replayEnd(timeline) - 1).alpha).toBeLessThan(0.1);
    });
});

describe("replay animations", () => {
    type History = FightInfo["attributes"]["history"];
    const unit = (id: number) => ({ kind: "unit" as const, id });
    /** A fight with this history, and its scene `frame` frames after event `index` starts */
    function play(history: History) {
        const f = fight({ history });
        const layout = replayLayout(f, smallGrid());
        const timeline = replayTimeline(f, layout);
        const explosions = replayExplosions(f, layout, timeline);
        const scene = (index: number, frame: number) =>
            replayScene(f, layout, timeline, explosions, eventStart(timeline, index) + frame);
        const segment = (index: number) => timeline.find((s) => s.kind === "event" && s.index === index)!;
        return {
            explosions,
            scene,
            segment,
            timeline,
            at: (t: number) => replayScene(f, layout, timeline, explosions, t),
        };
    }
    const hit = (damage: number): History[number] => ({
        kind: "assault",
        assaults: [{ source: unit(1), target: unit(3), damage }],
    });
    const view = (scene: ReplayScene, key: string) => scene.actors.find((v) => v.actor.key === key)!;

    it("covers a target with explosions, more of them for more damage", () => {
        const count = (damage: number) => play([hit(damage)]).explosions.get("unit:3")?.length ?? 0;
        expect(count(1)).toBe(0);
        expect(count(200)).toBeGreaterThan(count(15));
        expect(play([hit(200)]).explosions.has("unit:1")).toBe(false);
    });

    it("plays each explosion in full, the same at each seek", () => {
        const { explosions, at } = play([hit(200)]);
        const { start } = explosions.get("unit:3")![0]!;
        const frames = Array.from(
            { length: EXPLOSION_FRAMES },
            (_, i) => view(at(start + i), "unit:3").explosions[0]!.frame,
        );
        expect(frames).toEqual(Array.from({ length: EXPLOSION_FRAMES }, (_, i) => i));
        expect(view(at(start), "unit:3").explosions).toEqual(view(at(start), "unit:3").explosions);
    });

    it("lets the explosions of a hit run into the next event", () => {
        const { explosions, segment } = play([hit(500), hit(1)]);
        const next = segment(1).start;
        expect(explosions.get("unit:3")!.some((e) => e.start < next && e.start + EXPLOSION_FRAMES > next)).toBe(true);
    });

    it("blows up what is destroyed as long as it falls, ship or building", () => {
        const { explosions, segment } = play([
            { kind: "destroy", actors: [unit(3), { kind: "building", id: 9 }] },
            hit(500),
        ]);
        for (const key of ["unit:3", "building:9"]) {
            const starts = explosions.get(key)!.map((e) => e.start);
            expect(starts.length).toBeGreaterThan(3);
            // Nothing explodes once it is gone, whatever hits it
            expect(Math.max(...starts)).toBeLessThan(segment(0).end);
        }
    });

    it("whitens then reddens those who shoot, not their targets", () => {
        const { scene, segment } = play([hit(15)]);
        expect(view(scene(0, 0), "unit:1")).toMatchObject({ flash: 1, glow: true });
        expect(view(scene(0, 5), "unit:1")).toMatchObject({ flash: 0, glow: true });
        expect(view(scene(0, 0), "unit:3")).toMatchObject({ flash: 0, glow: false });
        expect(view(scene(0, segment(0).end - segment(0).start - 1), "unit:1").glow).toBe(false);
    });

    it("leaves a trail that fades out before the event ends", () => {
        const { at, segment } = play([hit(15)]);
        const { start, end } = segment(0);
        const trails = Array.from({ length: end - start }, (_, i) => at(start + i).trails);
        expect(Math.max(...trails.map((l) => l.length))).toBeGreaterThan(10);
        expect(trails.at(-1)).toHaveLength(0);
        for (const trail of trails.flat()) expect(trail.alpha).toBeLessThanOrEqual(1);
    });

    it("puts a cloud on a Flower's target, without damage nor explosion", () => {
        const { at, segment, explosions } = play([
            { kind: "flower", assaults: [{ source: { kind: "building", id: 9 }, target: unit(1), damage: 0 }] },
        ]);
        const { start, end } = segment(0);
        const views = Array.from({ length: end - start }, (_, i) => view(at(start + i), "unit:1"));
        const clouds = views.flatMap((v) => v.spells);
        expect(clouds).toHaveLength(20);
        expect(clouds.at(-1)!.scale).toBeGreaterThan(clouds[0]!.scale);
        expect(clouds.at(-1)!.alpha).toBeLessThan(clouds[0]!.alpha);
        expect(views.at(-1)!.life).toBe(60);
        expect(explosions.size).toBe(0);
    });

    it("slides the life bars to their value, and hides them during a destruction", () => {
        const { at, scene, segment } = play([hit(15), { kind: "destroy", actors: [unit(3)] }]);
        const { start, end } = segment(0);
        const views = Array.from({ length: end - start }, (_, i) => view(at(start + i), "unit:3"));
        const landed = views.findIndex((v) => v.life === 5);
        expect(views[landed]!.shownLife).toBe(20);
        expect(views[landed + 1]!.shownLife).toBeCloseTo(17);
        expect(views.at(-1)!.shownLife).toBe(5);
        expect(scene(1, 0).actors.some((v) => v.showLife)).toBe(false);
    });

    it("has the ships face each other, and the attackers turn round to leave", () => {
        const { scene, at, timeline } = play([hit(1)]);
        expect(view(scene(0, 0), "unit:1").facing).toBe(1);
        expect(view(scene(0, 0), "unit:3").facing).toBe(-1);
        const leave = timeline.find((s) => s.kind === "leave")!;
        expect(view(at(leave.end - 1), "unit:1").facing).toBe(-1);
    });
});
