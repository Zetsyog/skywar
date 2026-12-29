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

/** Frame rate of the original client's SWF */
export const FRAMES_PER_SECOND = 40;
// Durations in frames, from the counters of Fight.update
const INTRO_FRAMES = 20;
const ARRIVE_STAGGER = 3;
const ARRIVE_FRAMES = 30;
/** Most frames a shot waits before it leaves (Projectile.wait) */
const SHOT_DELAY_FRAMES = 24;
const SHOT_FLIGHT_FRAMES = 20;
/** A target shakes less and less after a hit (updateShake) */
const SHAKE_FRAMES = 15;
/** The most a life bar takes to reach its new value, at LIFE_EASE a frame: the volley ends then (updateShake) */
const SETTLE_FRAMES = 21;
/** Part of the gap to its value that a life bar keeps each frame */
const LIFE_EASE = 0.8;
/** Frames of mcExplosion before it removes itself */
export const EXPLOSION_FRAMES = 19;
/** Frames of fxSpell before it removes itself, and the scale it grows to */
const SPELL_FRAMES = 20;
const SPELL_SCALE = 1.66;
/** The trail fades by a step of this alpha every few frames (initPlasma, update) */
const TRAIL_FADE = 36 / 255;
const TRAIL_FADE_FRAMES = 3;
/** Alpha of the wide band of mcQueue, around its opaque core */
const TRAIL_HALO = 0.3;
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

/** A number from 0 to 1 that depends only on its inputs, in place of the original's Math.random */
function noise(a: number, b: number): number {
    const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return v - Math.floor(v);
}

/**
 * @returns how long shot `index` of event `event` waits before it leaves. The original drew it at random;
 * this spreads the shots the same way, but the same each time the replay is seeked.
 */
export function shotDelay(event: number, index: number): number {
    return Math.floor(noise(event + 1, index + 1) * SHOT_DELAY_FRAMES);
}

/** @returns how many frames event `index` of the history lasts, without the gap after it */
function eventFrames(event: FightEvent, index: number): number {
    if (event.kind === "destroy") return DESTROY_FRAMES;
    const lastDelay = Math.max(0, ...event.assaults.map((_, i) => shotDelay(index, i)));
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
    const units = layout.actors.filter((a) => a.kind === "unit").length;
    // Every ship counts in the arrival's delays, only the attackers in the departure's (updateFightMove)
    const moveFrames = (last: number) => Math.ceil((last + ARRIVE_FRAMES) / ARRIVE_STAGGER);
    const segments: Segment[] = [];
    let t = 0;
    const push = (kind: SegmentKind, frames: number, index = -1) => {
        segments.push({ kind, start: t, end: t + frames, index });
        t += frames;
    };
    push("intro", INTRO_FRAMES);
    push("arrive", moveFrames(units));
    fight.attributes.history.forEach((event, i) => {
        push("event", eventFrames(event, i) + GAP_FRAMES, i);
    });
    push("linger", LINGER_FRAMES);
    push("leave", moveFrames(attackers));
    push("outro", OUTRO_FRAMES);
    return segments;
}

/** @returns the segment playing at frame t; the last one once the replay is over */
export function segmentAt(timeline: readonly Segment[], t: number): Segment {
    const segment = timeline.find((s) => t < s.end) ?? timeline.at(-1);
    if (!segment) throw new Error("a replay timeline is never empty");
    return segment;
}

/** An explosion on an actor (fxBoom): it plays on it in full, and follows it */
export interface Explosion {
    /** Frame of the replay where it starts */
    start: number;
    /** From the actor's centre */
    dx: number;
    dy: number;
}

/**
 * @returns every explosion of the replay, by actor. One follows a hit for a while, longer and denser with the
 * damage, and may run into the next event (hitEnt, updateBooms); more cover what is destroyed as it falls
 * (updateDestroy).
 */
export function replayExplosions(
    fight: FightInfo,
    layout: ReplayLayout,
    timeline: readonly Segment[],
): Map<string, Explosion[]> {
    const hits = new Map<string, Map<number, number>>();
    const falls = new Map<string, number>();
    for (const segment of timeline) {
        const event = segment.kind === "event" ? fight.attributes.history[segment.index] : undefined;
        if (!event) continue;
        if (event.kind === "destroy") {
            for (const actor of event.actors) falls.set(actorKey(actor), segment.start);
        } else if (event.kind !== "flower") {
            event.assaults.forEach((assault, i) => {
                const key = actorKey(assault.target);
                const frames = hits.get(key) ?? new Map<number, number>();
                frames.set(segment.start + shotDelay(segment.index, i) + SHOT_FLIGHT_FRAMES, assault.damage);
                hits.set(key, frames);
            });
        }
    }

    const explosions = new Map<string, Explosion[]>();
    layout.actors.forEach((actor, seed) => {
        // The population is an empty clip, and not among the entities that explode
        if (actor.kind !== "unit" && actor.kind !== "building") return;
        const ray = actor.kind === "unit" ? 6 : actor.size / 2;
        const list: Explosion[] = [];
        /** One chance in four of an explosion (fxBoom) */
        const boomAt = (frame: number, salt: number) => {
            const n = seed * 10 + salt;
            if (noise(frame, n) >= 0.25) return;
            list.push({
                start: frame,
                dx: (noise(frame, n + 1) * 2 - 1) * ray,
                dy: (noise(frame, n + 2) * 2 - 1) * ray,
            });
        };
        const fall = falls.get(actor.key);
        const gone = fall === undefined ? Infinity : fall + DESTROY_FRAMES;
        const actorHits = [...(hits.get(actor.key) ?? [])].sort(([a], [b]) => a - b);
        actorHits.forEach(([start, damage], i) => {
            // A new hit takes over from the previous one
            const end = Math.min(gone, actorHits[i + 1]?.[0] ?? Infinity);
            let boom = damage / 15;
            for (let frame = start; frame < end && boom > 0; frame++) {
                if (noise(frame, seed * 10) < boom) boomAt(frame, 1);
                boom *= 0.92;
                if (boom < 0.1) break;
            }
        });
        if (fall !== undefined) for (let frame = fall; frame < gone; frame++) boomAt(frame, 5);
        if (list.length > 0) explosions.set(actor.key, list);
    });
    return explosions;
}

/** How an actor is drawn at a frame */
export interface ActorView {
    actor: ReplayActor;
    x: number;
    y: number;
    alpha: number;
    rotation: number;
    /** 1 as its picture is, facing left; -1 mirrored */
    facing: 1 | -1;
    life: number;
    /** What its life bar shows: it slides to `life` */
    shownLife: number;
    showLife: boolean;
    /** How white it is, from 0 to 1, as it shoots */
    flash: number;
    /** Red inside its edges: it is one of the volley's shooters */
    glow: boolean;
    /** From its centre; `frame` counts from 0 to EXPLOSION_FRAMES - 1 */
    explosions: { dx: number; dy: number; frame: number }[];
    /** The clouds of Parasite on it (fxSpell) */
    spells: { rotation: number; scale: number; alpha: number }[];
}

/** A shot in flight; `scale` is that of its clip, a disc 4 px wide */
export interface ShotView {
    x: number;
    y: number;
    scale: number;
}

/** A piece of a shot's trail (mcQueue drawn in the plasma), `scale` being its thickness */
export interface TrailView {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    scale: number;
    /** Of its thin core and of the wider band around it */
    alpha: number;
    haloAlpha: number;
}

export interface ReplayScene {
    /** How visible the fight is: it fades in and out */
    alpha: number;
    actors: ActorView[];
    shots: ShotView[];
    trails: TrailView[];
    /** Events over, for the "step n / N" counter */
    step: number;
}

const ease = (c: number) => 0.5 - Math.cos(Math.min(1, Math.max(0, c)) * Math.PI) / 2;

/**
 * @returns everything to draw at frame t; `explosions` is what `replayExplosions` returns
 */
export function replayScene(
    fight: FightInfo,
    layout: ReplayLayout,
    timeline: readonly Segment[],
    explosions: ReadonlyMap<string, readonly Explosion[]>,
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
    const trails: TrailView[] = [];
    const landed: { key: string; since: number; damage: number }[] = [];
    const spells = new Map<string, ActorView["spells"]>();
    const shooters = new Set<string>();
    if (event && event.kind !== "destroy") {
        event.assaults.forEach((assault, i) => {
            const source = byKey.get(actorKey(assault.source));
            const target = byKey.get(actorKey(assault.target));
            if (!source || !target) return;
            shooters.add(source.key);
            // Frames since it left
            const age = local - shotDelay(segment.index, i);
            if (age <= 0) return;
            const scale = (event.kind === "flower" ? 30 : shotScale(assault.damage)) / 100;
            const at = (frame: number) => {
                const c = Math.min(1, frame / SHOT_FLIGHT_FRAMES);
                return {
                    x: source.x + (target.x - source.x) * c,
                    y: source.y + (target.y - source.y) * c - Math.sin(c * Math.PI) * SHOT_ARC,
                };
            };
            // One piece of trail for each frame of flight but the first, fading since that frame
            for (let frame = 1; frame < Math.min(age, SHOT_FLIGHT_FRAMES); frame++) {
                const drawn = t - age + frame + 1;
                const fades = Math.max(0, Math.floor(t / TRAIL_FADE_FRAMES) - Math.floor(drawn / TRAIL_FADE_FRAMES));
                const alpha = 1 - fades * TRAIL_FADE;
                if (alpha <= 0) continue;
                const from = at(frame);
                const to = at(Math.min(age, frame + 1));
                trails.push({
                    x1: from.x,
                    y1: from.y,
                    x2: to.x,
                    y2: to.y,
                    scale: scale * 0.8,
                    alpha,
                    haloAlpha: Math.max(0, TRAIL_HALO - fades * TRAIL_FADE),
                });
            }
            if (age < SHOT_FLIGHT_FRAMES) {
                shots.push({ ...at(age), scale });
                return;
            }
            const since = age - SHOT_FLIGHT_FRAMES;
            landed.push({ key: target.key, since, damage: event.kind === "flower" ? 0 : assault.damage });
            if (event.kind === "flower" && since < SPELL_FRAMES) {
                const c = since / SPELL_FRAMES;
                const onTarget = spells.get(target.key) ?? [];
                onTarget.push({
                    rotation: noise(segment.index + 1, i + 1) * 2 * Math.PI,
                    scale: 1 + (SPELL_SCALE - 1) * c,
                    alpha: 1 - c,
                });
                spells.set(target.key, onTarget);
            }
        });
    }

    // The damage is taken as each shot lands (hitEnt), and the life bar slides after it (updateShake)
    const lastHit = new Map<string, number>();
    const shownLife = new Map<string, number>();
    landed.sort((a, b) => b.since - a.since);
    for (const { key, since, damage } of landed) {
        const life = state.life.get(key) ?? 0;
        const previous = lastHit.get(key);
        // Where the bar was when this shot landed
        const shown =
            previous === undefined
                ? life
                : life + ((shownLife.get(key) ?? life) - life) * LIFE_EASE ** (previous - since);
        shownLife.set(key, shown);
        state.life.set(key, Math.max(0, life - damage));
        lastHit.set(key, since);
    }
    for (const [key, since] of lastHit) {
        const life = state.life.get(key) ?? 0;
        const gap = ((shownLife.get(key) ?? life) - life) * LIFE_EASE ** since;
        const snap = (byKey.get(key)?.maxLife ?? 0) / 100;
        shownLife.set(key, gap > snap ? life + gap : life);
    }

    // Destroyed actors fall, turn and fade (updateDestroy)
    const falling = new Set(event?.kind === "destroy" ? event.actors.map(actorKey) : []);
    const fall = event?.kind === "destroy" ? Math.min(1, local / DESTROY_FRAMES) : 0;

    // Attackers fly in and out one after the other (updateFightMove)
    const attackers = layout.actors.filter((a) => a.isAttacker);
    const units = layout.actors.filter((a) => a.kind === "unit").length;
    const moveProgress = (actor: ReplayActor): number => {
        if (!actor.isAttacker) return 1;
        const k = attackers.indexOf(actor);
        if (segment.kind === "intro") return 0;
        if (segment.kind === "arrive") return ease((local * ARRIVE_STAGGER - (units - 1 - k)) / ARRIVE_FRAMES);
        if (segment.kind === "leave") return 1 - ease((local * ARRIVE_STAGGER - (k + 1)) / ARRIVE_FRAMES);
        if (segment.kind === "outro") return 0;
        return 1;
    };
    const leaving = segment.kind === "leave" || segment.kind === "outro";
    const fighting = segment.kind === "event" || segment.kind === "linger";
    const firing = event !== undefined && local < segment.end - segment.start - GAP_FRAMES;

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
        if (sinceHit !== undefined && sinceHit < SHAKE_FRAMES) {
            const shake = Math.pow(0.85, sinceHit);
            const scale = actor.kind === "unit" ? 1 : 1 / 3;
            x += (noise(Math.floor(t), actor.x + actor.y) * 2 - 1) * shake * SHAKE_PX * scale;
        }
        if (falling.has(actor.key)) {
            if (actor.kind === "unit") {
                y += (20 + noise(actor.x, actor.y) * 40) * fall;
                rotation = ((noise(actor.y, actor.x) * 2 - 1) * Math.PI * fall) / 4;
            }
            alpha = Math.min(1, 3 - 3 * fall);
        }
        const life = state.life.get(actor.key) ?? actor.life;
        actors.push({
            actor,
            x,
            y,
            alpha,
            rotation,
            // The attackers turn round as they start to leave
            facing: actor.isAttacker && !(leaving && progress < 1) ? 1 : -1,
            life,
            shownLife: shownLife.get(actor.key) ?? life,
            // No bar shows during a destruction (initDestroy)
            showLife: fighting && event?.kind !== "destroy" && actor.maxLife > 0,
            flash: shooters.has(actor.key) ? Math.max(0, 1 - local / 2) : 0,
            glow: firing && shooters.has(actor.key),
            explosions: (explosions.get(actor.key) ?? [])
                .filter((e) => e.start <= t && t < e.start + EXPLOSION_FRAMES)
                .map(({ dx, dy, start }) => ({ dx, dy, frame: Math.floor(t - start) })),
            spells: spells.get(actor.key) ?? [],
        });
    }

    let alpha = 1;
    if (segment.kind === "intro") alpha = local / INTRO_FRAMES;
    if (segment.kind === "outro") alpha = 1 - local / OUTRO_FRAMES;

    return { alpha, actors, shots, trails, step: Math.min(history.length, step + (event ? 1 : 0)) };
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
