import { Application, useTick } from "@pixi/react";
import type { Graphics } from "pixi.js";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { buildingSize, isBuildingType, type BuildingType, type FightInfo } from "@skywar/common";
import { asset, useTexture } from "../assets.ts";
import { playerColor } from "../colors.ts";
import {
    eventStart,
    replayEnd,
    replayLayout,
    replayScene,
    replayTimeline,
    segmentAt,
    STAGE_HEIGHT,
    STAGE_WIDTH,
    TILE_PX,
    type ActorView,
    type ReplayLayout,
    type ReplayScene,
} from "../fight/replay.ts";
import { useGame } from "../gameContext.ts";

const SPEEDS = [1, 2, 4] as const;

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
        <pixiContainer x={view.x} y={view.y} rotation={view.rotation} alpha={view.alpha}>
            <pixiGraphics draw={draw} />
            {texture.width > 1 && <pixiSprite texture={texture} x={-half} y={-half} />}
        </pixiContainer>
    );
}

function ActorSprite({ view }: { view: ActorView }) {
    const { actor } = view;
    if (actor.kind === "building" && actor.type !== null && isBuildingType(actor.type))
        return <BuildingIcon view={view} type={actor.type} />;
    // The population is an empty clip in the original (Fight.buildIsle): only its shots show
    if (actor.kind !== "unit") return null;
    return <ShipSprite view={view} />;
}

function ShipSprite({ view }: { view: ActorView }) {
    const { actor } = view;
    const texture = useTexture(asset(`ship/icon/ic_${actor.type ?? ""}.png`));
    // Ships take their owner's colour, and flash white when they shoot or are hit (Fight.initAssaults)
    const tint = view.flash ? 0xffffff : playerColor(actor.ownerId);
    // Nothing until the texture is loaded: the placeholder is 1 pixel wide
    const scale = texture.width > 1 ? actor.size / texture.width : 0;
    return (
        <pixiSprite
            texture={texture}
            x={view.x}
            y={view.y}
            anchor={0.5}
            // The attackers face left, towards the island
            scale={{ x: actor.isAttacker ? -scale : scale, y: scale }}
            rotation={view.rotation}
            alpha={view.alpha}
            tint={tint}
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

/** Shots, bursts and life bars, drawn again every frame */
function Effects({ scene }: { scene: ReplayScene }) {
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            for (const view of scene.actors) {
                if (!view.showLife) continue;
                // mcShipLifeBar, 14 px above the centre: a 22 × 5 shade, then a 20 × 3 bar 1 px inside it
                const ratio = Math.min(1, Math.max(0, view.life / view.actor.maxLife));
                g.rect(view.x - 11, view.y - 17, 22, 5).fill({ color: 0x000000, alpha: 0.3 });
                g.rect(view.x - 10, view.y - 16, 20 * ratio, 3).fill(lifeColor(ratio));
            }
            for (const shot of scene.shots) {
                g.moveTo(shot.trailX, shot.trailY)
                    .lineTo(shot.x, shot.y)
                    .stroke({ width: shot.radius * 1.4, color: shot.color, alpha: 0.4 });
                g.circle(shot.x, shot.y, shot.radius).fill(shot.color);
            }
            for (const burst of scene.bursts) {
                g.circle(burst.x, burst.y, burst.radius).fill({ color: burst.color, alpha: burst.alpha * 0.6 });
            }
        },
        [scene],
    );
    return <pixiGraphics draw={draw} />;
}

function ReplayStage({
    fight,
    layout,
    t,
    onTick,
}: {
    fight: FightInfo;
    layout: ReplayLayout;
    t: number;
    onTick: (frames: number) => void;
}) {
    // The original fights over a snapshot of the screen (Fight.initScreen) with the island hidden: the race's
    // background, mcBackground (mcBackground2, map_race1.png, is race 1's)
    const background = useTexture(asset("background/map.png"));
    const timeline = useMemo(() => replayTimeline(fight, layout), [fight, layout]);
    const scene = replayScene(fight, layout, timeline, t);
    useTick((ticker) => {
        onTick(ticker.deltaTime);
    });
    return (
        <>
            <pixiSprite texture={background} width={STAGE_WIDTH} height={STAGE_HEIGHT} />
            <pixiContainer alpha={scene.alpha}>
                <IslandTiles layout={layout} />
                {scene.actors.map((view) => (
                    <ActorSprite key={view.actor.key} view={view} />
                ))}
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
    const end = replayEnd(timeline);
    const total = fight.attributes.history.length;
    const [t, setT] = useState(0);
    const [playing, setPlaying] = useState(true);
    const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
    const step = replayScene(fight, layout, timeline, Math.min(t, end - 1)).step;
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
                <ReplayStage fight={fight} layout={layout} t={Math.min(t, end - 1)} onTick={onTick} />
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
