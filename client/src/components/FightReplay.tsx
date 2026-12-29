import { Application, useTick } from "@pixi/react";
import { GlowFilter } from "pixi-filters";
import { Rectangle, Texture, type Graphics } from "pixi.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { buildingSize, isBuildingType, type BuildingType, type FightInfo } from "@skywar/common";
import { asset, useTexture } from "../assets.ts";
import { playerColor } from "../colors.ts";
import {
    EXPLOSION_FRAMES,
    eventStart,
    FRAMES_PER_SECOND,
    replayEnd,
    replayExplosions,
    replayLayout,
    replayScene,
    replayTimeline,
    segmentAt,
    STAGE_HEIGHT,
    STAGE_WIDTH,
    TILE_PX,
    type ActorView,
    type Explosion,
    type ReplayLayout,
    type ReplayScene,
    type Segment,
} from "../fight/replay.ts";
import { useGame } from "../gameContext.ts";

const SPEEDS = [1, 2, 4] as const;

/** Size of a frame of mcExplosion */
const EXPLOSION_PX = 18;
/** The centre of fxSpell in its picture, 86 × 80 px */
const SPELL_ANCHOR = { x: 0.5, y: 0.5 };
/** Colour of Parasite's cloud (Fight.fxSpell) */
const SPELL_COLOR = 0xffcc00;
/** The red edges of those who shoot (Fight.initAssaults) */
const SHOOTER_GLOW = [
    new GlowFilter({ distance: 2, outerStrength: 0, innerStrength: 4, color: 0xff0000, quality: 0.5 }),
];

/** @returns `from` mixed with white: `amount` 0 leaves it, 1 is white (Col.setPercentColor) */
function whiten(from: number, amount: number): number {
    let result = 0;
    for (const shift of [16, 8, 0]) {
        const channel = (from >> shift) & 0xff;
        result |= Math.round(channel + (255 - channel) * amount) << shift;
    }
    return result;
}

/** @returns the colour of a life bar (Fight.updateShake) */
function lifeColor(ratio: number): number {
    if (ratio < 0.25) return 0xff0000;
    if (ratio < 0.5) return 0xff8800;
    if (ratio < 0.75) return 0xffff00;
    return 0x00ff00;
}

/** The race 0 background of mcIconesBatiments (its bg clip, frame 1), under every icon */
const ICON_BACKGROUND = 0x888888;
/** The icons are 23 px wide, one more than the tiles they are laid on */
const ICON_PX = TILE_PX + 1;

/**
 * @returns the frame of mcIconesBatiments a building shows (Isle.displayBld): its icon once built, "Ch" while
 * it is built, and the bare land before. A big one before its start asks for a 4th frame of the "Ch" clip,
 * which has 3: Flash stops on the last, the land.
 */
function buildingIcon(type: BuildingType, progress: number): string {
    if (progress >= 1) return `fight/building/${type}.png`;
    if (progress <= 0) return "fight/land.png";
    return buildingSize(type) > 1 ? "fight/construction_big.png" : "fight/construction.png";
}

/** A building, as mcIconesBatiments: the race's grey square, twice as large for a big one, and its icon */
function BuildingIcon({ view, type }: { view: ActorView; type: BuildingType }) {
    const texture = useTexture(asset(buildingIcon(type, view.actor.progress)));
    const half = view.actor.size / 2;
    const background = (ICON_PX * view.actor.size) / TILE_PX;
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            g.rect(-half, -half, background, background).fill(ICON_BACKGROUND);
        },
        [half, background],
    );
    return (
        <pixiContainer filters={view.glow ? SHOOTER_GLOW : []}>
            <pixiGraphics draw={draw} />
            {texture.width > 1 && <pixiSprite texture={texture} x={-half} y={-half} />}
            {view.flash > 0 && (
                <pixiSprite
                    texture={Texture.WHITE}
                    x={-half}
                    y={-half}
                    width={background}
                    height={background}
                    alpha={view.flash}
                />
            )}
        </pixiContainer>
    );
}

/** @returns the frames of the explosion's strip */
function cutExplosion({ source }: Texture): Texture[] {
    // Pixel art: it stays sharp when the replay is scaled
    source.scaleMode = "nearest";
    return Array.from(
        { length: EXPLOSION_FRAMES },
        (_, i) => new Texture({ source, frame: new Rectangle(i * EXPLOSION_PX, 0, EXPLOSION_PX, EXPLOSION_PX) }),
    );
}

/** The frames of the explosion, destroyed with the replay */
function useExplosionFrames(): Texture[] {
    const strip = useTexture(asset("fight/explosion.png"));
    const frames = useMemo(() => (strip === Texture.EMPTY ? [] : cutExplosion(strip)), [strip]);
    useEffect(
        () => () => {
            for (const frame of frames) frame.destroy();
        },
        [frames],
    );
    return frames;
}

/** An actor, with the explosions and the clouds that follow it */
function ActorSprite({ view, explosion, spell }: { view: ActorView; explosion: Texture[]; spell: Texture }) {
    const { actor } = view;
    // The population is an empty clip in the original (Fight.buildIsle): only its shots show
    if (actor.kind !== "unit" && actor.kind !== "building") return null;
    return (
        <pixiContainer x={view.x} y={view.y} rotation={view.rotation} alpha={view.alpha}>
            {actor.kind === "unit" ? (
                <ShipSprite view={view} />
            ) : (
                actor.type !== null && isBuildingType(actor.type) && <BuildingIcon view={view} type={actor.type} />
            )}
            {view.spells.map((cloud, i) => (
                <pixiSprite
                    key={`spell ${i.toString()}`}
                    texture={spell}
                    anchor={SPELL_ANCHOR}
                    rotation={cloud.rotation}
                    scale={cloud.scale}
                    alpha={cloud.alpha}
                    tint={SPELL_COLOR}
                />
            ))}
            {view.explosions.map((e, i) => (
                <pixiSprite
                    key={`explosion ${i.toString()}`}
                    texture={explosion[e.frame] ?? Texture.EMPTY}
                    anchor={0.5}
                    x={e.dx}
                    y={e.dy}
                />
            ))}
        </pixiContainer>
    );
}

function ShipSprite({ view }: { view: ActorView }) {
    const { actor } = view;
    const texture = useTexture(asset(`ship/icon/ic_${actor.type ?? ""}.png`));
    // Nothing until the texture is loaded: the placeholder is 1 pixel wide
    const scale = texture.width > 1 ? actor.size / texture.width : 0;
    return (
        <pixiSprite
            texture={texture}
            anchor={0.5}
            scale={{ x: view.facing * scale, y: scale }}
            // Ships take their owner's colour, and flash white when they shoot (Fight.initAssaults)
            tint={whiten(playerColor(actor.ownerId), view.flash)}
            filters={view.glow ? SHOOTER_GLOW : []}
        />
    );
}

/**
 * The island's land under the buildings (Fight.buildIsle): mcIconesBatiments on its bare land frame, one a tile,
 * each overlapping the previous by a pixel. The original sets an overlay blend on them, which the reference
 * screenshots (Ruffle) do not show; they are drawn as those show them.
 */
function IslandTiles({ layout }: { layout: ReplayLayout }) {
    const land = useTexture(asset("fight/land.png"));
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            if (land.width <= 1) return;
            for (const tile of layout.tiles) {
                g.rect(tile.x, tile.y, ICON_PX, ICON_PX).fill(ICON_BACKGROUND);
                g.texture(land, 0xffffff, tile.x, tile.y);
            }
        },
        [layout, land],
    );
    return <pixiGraphics draw={draw} />;
}

/**
 * The trails of the shots: mcQueue, an opaque line 2 px wide in a band of 6 px, drawn in a plasma that fades and is
 * blended in overlay (Fight.initPlasma)
 */
function Trails({ scene }: { scene: ReplayScene }) {
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            for (const trail of scene.trails) {
                for (const [width, alpha] of [
                    [6, trail.haloAlpha],
                    [2, trail.alpha],
                ] as const) {
                    if (alpha <= 0) continue;
                    g.moveTo(trail.x1, trail.y1)
                        .lineTo(trail.x2, trail.y2)
                        .stroke({ width: width * trail.scale, color: 0xffffff, alpha });
                }
            }
        },
        [scene],
    );
    return <pixiGraphics draw={draw} blendMode="overlay" />;
}

/** Shots, with the life bars over them, drawn again every frame */
function Effects({ scene }: { scene: ReplayScene }) {
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            // mcProjectile: a yellow disc 4 px wide with an orange heart
            for (const shot of scene.shots) {
                g.circle(shot.x, shot.y, 2 * shot.scale).fill(0xffcc00);
                g.circle(shot.x, shot.y, shot.scale).fill(0xff9900);
            }
            for (const view of scene.actors) {
                if (!view.showLife) continue;
                // mcShipLifeBar, 14 px above the actor's place, where it stays when the actor shakes: a 22 × 5 shade,
                // then a 20 × 3 bar 1 px inside it
                const { x, y, maxLife } = view.actor;
                const ratio = Math.min(1, Math.max(0, view.shownLife / maxLife));
                g.rect(x - 11, y - 17, 22, 5).fill({ color: 0x000000, alpha: 0.3 });
                g.rect(x - 10, y - 16, 20 * ratio, 3).fill(lifeColor(ratio));
            }
        },
        [scene],
    );
    return <pixiGraphics draw={draw} />;
}

function ReplayStage({
    fight,
    layout,
    timeline,
    explosions,
    t,
    onTick,
}: {
    fight: FightInfo;
    layout: ReplayLayout;
    timeline: Segment[];
    explosions: Map<string, Explosion[]>;
    t: number;
    onTick: (frames: number) => void;
}) {
    // The original fights over a snapshot of the screen (Fight.initScreen) with the island hidden: the race's
    // background, mcBackground (mcBackground2, map_race1.png, is race 1's)
    const background = useTexture(asset("background/map.png"));
    const explosion = useExplosionFrames();
    const spell = useTexture(asset("fight/spell.png"));
    const scene = replayScene(fight, layout, timeline, explosions, t);
    useTick((ticker) => {
        onTick((ticker.deltaMS / 1000) * FRAMES_PER_SECOND);
    });
    return (
        <>
            <pixiSprite texture={background} width={STAGE_WIDTH} height={STAGE_HEIGHT} />
            <pixiContainer alpha={scene.alpha}>
                <IslandTiles layout={layout} />
                {scene.actors.map((view) => (
                    <ActorSprite key={view.actor.key} view={view} explosion={explosion} spell={spell} />
                ))}
                <Trails scene={scene} />
                <Effects scene={scene} />
            </pixiContainer>
        </>
    );
}

/**
 * The animated replay of a fight: the attackers fly in, every volley of the history is played,
 * then they fly back (archive/client/jeu/src/inter/Fight.hx, Fight2.hx)
 */
export function FightReplay({ fight, onClose }: { fight: FightInfo; onClose: () => void }) {
    const { t: text } = useTranslation("client");
    const { gameInfo } = useGame();
    const grid =
        gameInfo.attributes.islands.find((i) => Number(i.id) === fight.attributes.islandId)?.attributes.grid ?? null;
    const layout = useMemo(() => replayLayout(fight, grid), [fight, grid]);
    const timeline = useMemo(() => replayTimeline(fight, layout), [fight, layout]);
    const explosions = useMemo(() => replayExplosions(fight, layout, timeline), [fight, layout, timeline]);
    const end = replayEnd(timeline);
    const total = fight.attributes.history.length;
    const [t, setT] = useState(0);
    const [playing, setPlaying] = useState(true);
    const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
    const step = replayScene(fight, layout, timeline, explosions, Math.min(t, end - 1)).step;
    const finished = t >= end;

    const onTick = useCallback(
        (frames: number) => {
            if (!playing) return;
            setT((current) => Math.min(end, current + frames * speed));
        },
        [playing, speed, end],
    );

    const segment = segmentAt(timeline, t);
    const nextEvent =
        segment.kind === "event"
            ? segment.index + 1
            : segment.kind === "intro" || segment.kind === "arrive"
              ? 0
              : total;

    return (
        <div id="fight-replay" role="dialog" aria-label={text("replay.title")}>
            <Application width={STAGE_WIDTH} height={STAGE_HEIGHT}>
                <ReplayStage
                    fight={fight}
                    layout={layout}
                    timeline={timeline}
                    explosions={explosions}
                    t={Math.min(t, end - 1)}
                    onTick={onTick}
                />
            </Application>
            <div className="replay-controls">
                <button
                    onClick={() => {
                        if (finished) setT(0);
                        setPlaying(finished || !playing);
                    }}
                >
                    {finished ? text("replay.replay") : playing ? text("replay.pause") : text("replay.play")}
                </button>
                <button
                    disabled={nextEvent >= total}
                    onClick={() => {
                        setT(eventStart(timeline, nextEvent));
                        setPlaying(false);
                    }}
                >
                    {text("replay.next")}
                </button>
                <button
                    onClick={() => {
                        setT(eventStart(timeline, total));
                        setPlaying(false);
                    }}
                >
                    {text("replay.end")}
                </button>
                <span className="replay-speed" role="group" aria-label={text("replay.speed")}>
                    {SPEEDS.map((s) => (
                        <button
                            key={s}
                            aria-pressed={speed === s}
                            className={speed === s ? "active" : ""}
                            onClick={() => {
                                setSpeed(s);
                            }}
                        >
                            ×{s}
                        </button>
                    ))}
                </span>
                <span className="replay-step">{text("replay.step", { step, total })}</span>
                <button className="close-replay" onClick={onClose}>
                    {text("common.close")}
                </button>
            </div>
        </div>
    );
}
