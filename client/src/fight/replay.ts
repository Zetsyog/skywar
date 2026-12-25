/**
 * The animated replay of a fight, as pure functions of time: where everything is and what it
 * shows at frame t. Port of archive/client/jeu/src/inter/Fight.hx and Fight2.hx, with their
 * per-frame counters turned into a timeline so the replay can be seeked.
 */
import {
    buildingFootprint,
    buildingSize,
    ISLAND_GRID_MAX,
    Tile,
    tileAt,
    type BuildingType,
    type FightActor,
    type FightEvent,
    type FightInfo,
    type ShipType,
} from "@skywar/common";

export const STAGE_WIDTH = 800;
export const STAGE_HEIGHT = 500;
/** Size of an island tile (Fight.buildIsle `ec`) */
export const TILE_PX = 22;
/** Spacing of the ships (Fight.placeUnits `ec`) */
const SHIP_SPACING = 28;
/** Size of a ship's picture in the replay, in pixels */
const SHIP_PX = 20;

// Durations in frames, at 60 frames a second, from the counters of Fight.update
const INTRO_FRAMES = 20;
const ARRIVE_STAGGER = 3;
const ARRIVE_FRAMES = 30;
/** Most frames a shot waits before it leaves (Projectile.wait) */
const SHOT_DELAY_FRAMES = 24;
const SHOT_FLIGHT_FRAMES = 20;
/** Shake and life bars settle after the last hit (updateShake) */
const SETTLE_FRAMES = 15;
const DESTROY_FRAMES = 50;
/** Between two events ("SALVE WAIT") */
const GAP_FRAMES = 10;
const LINGER_FRAMES = 20;
const OUTRO_FRAMES = 20;
/** Height of a shot's arc (moveProjectiles) */
const SHOT_ARC = 50;
const SHAKE_PX = 10;

/** One thing that takes part in the fight */
export interface ReplayActor {
    /** `actorKey` of the FightActor */
    key: string;
    kind: FightActor["kind"];
    type: ShipType | BuildingType | null;
    ownerId: number | null;
    isAttacker: boolean;
    /** Where it stands during the fight: the centre of its sprite */
    x: number;
    y: number;
    /** Where an attacker comes from and leaves to, off the screen */
    startX: number;
    /** Size of its sprite, in pixels */
    size: number;
    life: number;
    maxLife: number;
    /** How far a building's construction went, from 0 to 1; 1 for the others */
    progress: number;
}

export interface ReplayLayout {
    actors: ReplayActor[];
    /** Top-left corners of the island's land tiles */
    tiles: { x: number; y: number }[];
}

/** @returns a key that names an actor of the fight */
export function actorKey(actor: FightActor): string {
    switch (actor.kind) {
        case "unit":
        case "building":
            return `${actor.kind}:${actor.id.toString()}`;
        case "population":
        case "stakes":
            return actor.kind;
    }
}

/**
 * @returns the island in the middle of [0, isleLine], the defending ships in a block on the left
 * and the attackers on the right (Fight.placeUnits, Fight.buildIsle, Fight2.linkBld)
 */
export function replayLayout(fight: FightInfo, grid: readonly (readonly Tile[])[] | null): ReplayLayout {
    const { units, buildings, defenderId } = fight.attributes;
    const defenders = units.filter((u) => !u.isAttacker);
    const attackers = units.filter((u) => u.isAttacker);
    // With nobody to defend it, the island moves left to leave room for the attackers
    const isleLine = defenders.length === 0 ? STAGE_WIDTH * 0.6 : STAGE_WIDTH;
    const unitLine = defenders.length === 0 ? 250 : 140;

    // The island's land, and the buildings' tiles in case the grid is unknown
    const land: { x: number; y: number }[] = [];
    if (grid) {
        for (let x = 0; x < ISLAND_GRID_MAX; x++) {
            for (let y = 0; y < ISLAND_GRID_MAX; y++) {
                if (tileAt(grid, x, y) !== Tile.EMPTY) land.push({ x, y });
            }
        }
    }
    const cells = [...land, ...buildings.flatMap((b) => buildingFootprint(b.x, b.y, buildingSize(b.type)))];
    if (cells.length === 0) cells.push({ x: 0, y: 0 });
    const xMin = Math.min(...cells.map((c) => c.x));
    const xMax = Math.max(...cells.map((c) => c.x));
    const yMin = Math.min(...cells.map((c) => c.y));
    const yMax = Math.max(...cells.map((c) => c.y));
    // As Fight.buildIsle does, from the tiles' top-left corners: the island ends up half a tile right and down
    const dx = (isleLine - (xMax - xMin) * TILE_PX) / 2 - xMin * TILE_PX;
    const dy = (STAGE_HEIGHT - (yMax - yMin) * TILE_PX) / 2 - yMin * TILE_PX;

    const actors: ReplayActor[] = [];
    for (const b of buildings) {
        const footprint = buildingFootprint(b.x, b.y, buildingSize(b.type));
        const left = Math.min(...footprint.map((t) => t.x));
        const top = Math.min(...footprint.map((t) => t.y));
        const size = buildingSize(b.type) * TILE_PX;
        const x = dx + left * TILE_PX + size / 2;
        actors.push({
            key: actorKey({ kind: "building", id: b.id }),
            kind: "building",
            type: b.type,
            ownerId: defenderId,
            isAttacker: false,
            x,
            y: dy + top * TILE_PX + size / 2,
            startX: x,
            size,
            life: b.life,
            maxLife: b.maxLife,
            progress: b.progress,
        });
    }
    const centre = {
        x: dx + ((xMin + xMax) * TILE_PX) / 2,
        y: dy + ((yMin + yMax) * TILE_PX) / 2,
    };
    for (const kind of ["population", "stakes"] as const) {
        actors.push({
            key: kind,
            kind,
            type: null,
            ownerId: defenderId,
            isAttacker: false,
            ...centre,
            startX: centre.x,
            size: 18,
            life: 0,
            maxLife: 0,
            progress: 1,
        });
    }

    for (const [side, group] of [defenders, attackers].entries()) {
        // 1 for the defenders, on the left; -1 for the attackers, on the right
        const sens = side === 0 ? 1 : -1;
        const rows = Math.ceil(Math.pow(Math.sqrt(group.length), 1.1));
        const columns = Math.ceil(group.length / Math.max(1, rows));
        const margin = unitLine - columns * SHIP_SPACING * 0.5;
        const top = (STAGE_HEIGHT - SHIP_SPACING * rows) / 2;
        group.forEach((unit, i) => {
            const column = Math.floor(i / rows);
            const row = i % rows;
            const x = STAGE_WIDTH * side + (margin + column * SHIP_SPACING) * sens;
            actors.push({
                key: actorKey({ kind: "unit", id: unit.id }),
                kind: "unit",
                type: unit.type,
                ownerId: unit.ownerId,
                isAttacker: unit.isAttacker,
                x,
                // mcMapShip frames are centred on the clip's origin
                y: top + row * SHIP_SPACING,
                startX: unit.isAttacker ? x - sens * (columns * SHIP_SPACING + margin) : x,
                // mcMapShip at 100%: its frames are 20 px, as the icons are
                size: SHIP_PX,
                life: unit.life,
                maxLife: unit.maxLife,
                progress: 1,
            });
        });
    }
    return { actors, tiles: land.map((c) => ({ x: dx + c.x * TILE_PX, y: dy + c.y * TILE_PX })) };
}

/** What the fight did to its actors after some of its events */
export interface ReplayState {
    life: Map<string, number>;
    destroyed: Set<string>;
}

function applyEvent(state: ReplayState, event: FightEvent) {
    switch (event.kind) {
        case "assault":
        case "stakes":
            for (const a of event.assaults) {
                const key = actorKey(a.target);
                state.life.set(key, Math.max(0, (state.life.get(key) ?? 0) - a.damage));
            }
            break;
        case "flower":
            break;
        case "destroy":
            for (const actor of event.actors) state.destroyed.add(actorKey(actor));
            break;
    }
}

/** @returns the life of each actor and who is destroyed once the first `step` events are over */
export function stateAfter(fight: FightInfo, layout: ReplayLayout, step: number): ReplayState {
    const state: ReplayState = {
        life: new Map(layout.actors.map((a) => [a.key, a.life])),
        destroyed: new Set(),
    };
    for (const event of fight.attributes.history.slice(0, step)) applyEvent(state, event);
    return state;
}

/** @returns the size of a shot, from Fight.initAssaults (a percent scale of the projectile clip) */
export function shotScale(damage: number): number {
    if (damage >= 100) return 400;
    if (damage >= 60) return 300;
    if (damage >= 30) return 200;
    if (damage >= 10) return 100;
    if (damage >= 5) return 60;
    return 30;
}

/**
 * @returns how long shot `index` of a volley waits before it leaves. The original drew it at random;
 * this spreads the shots the same way, but the same each time the replay is seeked.
 */
export function shotDelay(index: number): number {
    return (index * 7 + Math.floor(index / 3) * 5) % SHOT_DELAY_FRAMES;
}

/** @returns how many frames an event lasts */
function eventFrames(event: FightEvent): number {
    if (event.kind === "destroy") return DESTROY_FRAMES;
    const lastDelay = Math.max(0, ...event.assaults.map((_, i) => shotDelay(i)));
    return lastDelay + SHOT_FLIGHT_FRAMES + SETTLE_FRAMES;
}

export type SegmentKind = "intro" | "arrive" | "event" | "linger" | "leave" | "outro";

export interface Segment {
    kind: SegmentKind;
    start: number;
    end: number;
    /** For an event, its index in the history */
    index: number;
}

/** @returns the parts of the replay one after the other, in frames (Fight.update's steps) */
export function replayTimeline(fight: FightInfo, layout: ReplayLayout): Segment[] {
    const attackers = layout.actors.filter((a) => a.isAttacker).length;
    const moveFrames = Math.ceil((attackers + ARRIVE_FRAMES) / ARRIVE_STAGGER);
    const segments: Segment[] = [];
    let t = 0;
    const push = (kind: SegmentKind, frames: number, index = -1) => {
        segments.push({ kind, start: t, end: t + frames, index });
        t += frames;
    };
    push("intro", INTRO_FRAMES);
    push("arrive", moveFrames);
    fight.attributes.history.forEach((event, i) => {
        push("event", eventFrames(event) + GAP_FRAMES, i);
    });
    push("linger", LINGER_FRAMES);
    push("leave", moveFrames);
    push("outro", OUTRO_FRAMES);
    return segments;
}

/** @returns the segment playing at frame t; the last one once the replay is over */
export function segmentAt(timeline: readonly Segment[], t: number): Segment {
    const segment = timeline.find((s) => t < s.end) ?? timeline.at(-1);
    if (!segment) throw new Error("a replay timeline is never empty");
    return segment;
}

/** How an actor is drawn at a frame */
export interface ActorView {
    actor: ReplayActor;
    x: number;
    y: number;
    alpha: number;
    rotation: number;
    life: number;
    /** Hit or shooting: drawn brighter */
    flash: boolean;
    showLife: boolean;
}

/** A shot in flight */
export interface ShotView {
    x: number;
    y: number;
    /** Where it was a few frames ago, for its trail */
    trailX: number;
    trailY: number;
    radius: number;
    color: number;
}

/** A burst where a shot lands or a building falls */
export interface BurstView {
    x: number;
    y: number;
    radius: number;
    alpha: number;
    color: number;
}

export interface ReplayScene {
    /** How visible the fight is: it fades in and out */
    alpha: number;
    actors: ActorView[];
    shots: ShotView[];
    bursts: BurstView[];
    /** Events over, for the "step n / N" counter */
    step: number;
}

const ease = (c: number) => 0.5 - Math.cos(Math.min(1, Math.max(0, c)) * Math.PI) / 2;

/** A small number from 0 to 1 that depends only on its inputs, in place of the original's Math.random */
function noise(a: number, b: number): number {
    const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return v - Math.floor(v);
}

function shotColor(kind: FightEvent["kind"]): number {
    if (kind === "flower") return 0x00ff00;
    if (kind === "stakes") return 0xffcc00;
    return 0xff6600;
}

/**
 * @returns everything to draw at frame t
 */
export function replayScene(
    fight: FightInfo,
    layout: ReplayLayout,
    timeline: readonly Segment[],
    t: number,
): ReplayScene {
    const segment = segmentAt(timeline, t);
    const local = t - segment.start;
    const history = fight.attributes.history;
    const step =
        segment.kind === "event"
            ? segment.index
            : segment.kind === "intro" || segment.kind === "arrive"
              ? 0
              : history.length;
    const state = stateAfter(fight, layout, step);
    const event = segment.kind === "event" ? history[segment.index] : undefined;
    const byKey = new Map(layout.actors.map((a) => [a.key, a]));

    // Shots of the current volley, and the hits they made so far
    const shots: ShotView[] = [];
    const bursts: BurstView[] = [];
    const lastHit = new Map<string, number>();
    const shooting = new Set<string>();
    if (event && event.kind !== "destroy") {
        event.assaults.forEach((assault, i) => {
            const source = byKey.get(actorKey(assault.source));
            const target = byKey.get(actorKey(assault.target));
            if (!source || !target) return;
            const flight = (local - shotDelay(i)) / SHOT_FLIGHT_FRAMES;
            if (local < 6) shooting.add(source.key);
            const at = (c: number) => ({
                x: source.x + (target.x - source.x) * c,
                y: source.y + (target.y - source.y) * c - Math.sin(c * Math.PI) * SHOT_ARC,
            });
            if (flight > 0 && flight < 1) {
                const now = at(flight);
                const trail = at(Math.max(0, flight - 0.15));
                shots.push({
                    x: now.x,
                    y: now.y,
                    trailX: trail.x,
                    trailY: trail.y,
                    radius: 1.5 + Math.sqrt(shotScale(assault.damage) / 30) * 1.5,
                    color: shotColor(event.kind),
                });
            } else if (flight >= 1) {
                // Landed: take the damage now (hitEnt) and show a burst for a few frames
                const since = local - shotDelay(i) - SHOT_FLIGHT_FRAMES;
                const key = target.key;
                if (event.kind !== "flower")
                    state.life.set(key, Math.max(0, (state.life.get(key) ?? 0) - assault.damage));
                lastHit.set(key, Math.min(lastHit.get(key) ?? Infinity, since));
                if (since < 12) {
                    bursts.push({
                        x: target.x,
                        y: target.y,
                        radius: 4 + since * (event.kind === "flower" ? 0.8 : 1.2),
                        alpha: 1 - since / 12,
                        color: shotColor(event.kind),
                    });
                }
            }
        });
    }

    // Destroyed actors fall, turn and fade (updateDestroy), with explosions (fxBoom)
    const falling = new Set(event?.kind === "destroy" ? event.actors.map(actorKey) : []);
    const fall = event?.kind === "destroy" ? Math.min(1, local / DESTROY_FRAMES) : 0;

    // Attackers fly in and out one after the other (updateFightMove)
    const attackers = layout.actors.filter((a) => a.isAttacker);
    const moveProgress = (actor: ReplayActor): number => {
        if (!actor.isAttacker) return 1;
        const k = attackers.indexOf(actor);
        if (segment.kind === "intro") return 0;
        if (segment.kind === "arrive")
            return ease((local * ARRIVE_STAGGER - (attackers.length - 1 - k)) / ARRIVE_FRAMES);
        if (segment.kind === "leave") return 1 - ease((local * ARRIVE_STAGGER - k) / ARRIVE_FRAMES);
        if (segment.kind === "outro") return 0;
        return 1;
    };
    const fighting = segment.kind === "event" || segment.kind === "linger";

    const actors: ActorView[] = [];
    for (const actor of layout.actors) {
        if (actor.kind === "stakes") continue;
        if (state.destroyed.has(actor.key)) continue;
        const progress = moveProgress(actor);
        let x = actor.startX + (actor.x - actor.startX) * progress;
        let y = actor.y;
        let alpha = 1;
        let rotation = 0;
        const sinceHit = lastHit.get(actor.key);
        if (sinceHit !== undefined && sinceHit < SETTLE_FRAMES) {
            const shake = Math.pow(0.85, sinceHit);
            const scale = actor.kind === "unit" ? 1 : 1 / 3;
            x += (noise(t, actor.x) * 2 - 1) * shake * SHAKE_PX * scale;
        }
        if (falling.has(actor.key)) {
            if (actor.kind === "unit") {
                y += (20 + noise(actor.x, actor.y) * 40) * fall;
                rotation = ((noise(actor.y, actor.x) * 2 - 1) * Math.PI * fall) / 4;
            }
            alpha = Math.min(1, 3 - 3 * fall);
            if (noise(t, actor.y) < 0.25) {
                const spread = actor.size / 2;
                bursts.push({
                    x: actor.x + (noise(t, 1) * 2 - 1) * spread,
                    y: y + (noise(t, 2) * 2 - 1) * spread,
                    radius: 6 + noise(t, 3) * 6,
                    alpha: 0.9,
                    color: 0xffaa33,
                });
            }
        }
        actors.push({
            actor,
            x,
            y,
            alpha,
            rotation,
            life: state.life.get(actor.key) ?? actor.life,
            flash: shooting.has(actor.key) || (sinceHit !== undefined && sinceHit < 4),
            showLife: fighting && actor.maxLife > 0 && !falling.has(actor.key),
        });
    }

    let alpha = 1;
    if (segment.kind === "intro") alpha = local / INTRO_FRAMES;
    if (segment.kind === "outro") alpha = 1 - local / OUTRO_FRAMES;

    return { alpha, actors, shots, bursts, step: Math.min(history.length, step + (event ? 1 : 0)) };
}

/** @returns the frame where event `index` starts, or the end of the events */
export function eventStart(timeline: readonly Segment[], index: number): number {
    const segment = timeline.find((s) => s.kind === "event" && s.index === index);
    if (segment) return segment.start;
    return timeline.find((s) => s.kind === "linger")?.start ?? 0;
}

/** @returns the last frame of the replay */
export function replayEnd(timeline: readonly Segment[]): number {
    return timeline.at(-1)?.end ?? 0;
}
