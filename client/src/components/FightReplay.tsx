import { Application, useTick } from "@pixi/react";
import type { Graphics } from "pixi.js";
import { useCallback, useMemo, useState } from "react";
import type { FightInfo } from "@skywar/common";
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

function spritePath(view: ActorView): string {
    const { actor } = view;
    if (actor.kind === "unit") return `ship/icon/ic_${actor.type ?? ""}.png`;
    if (actor.kind === "building") return `building/${actor.type ?? ""}.png`;
    return "ui/race0/panel/icone_bonom.png";
}

function ActorSprite({ view }: { view: ActorView }) {
    const texture = useTexture(asset(spritePath(view)));
    const { actor } = view;
    const isUnit = actor.kind === "unit";
    // Ships take their owner's colour, and flash white when they shoot or are hit (Fight.initAssaults)
    const tint = isUnit && !view.flash ? playerColor(actor.ownerId) : 0xffffff;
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

/** The island's land under the buildings, as the original's overlay grid (Fight.buildIsle) */
function IslandTiles({ layout }: { layout: ReplayLayout }) {
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            for (const tile of layout.tiles) g.rect(tile.x + 1, tile.y + 1, TILE_PX - 2, TILE_PX - 2);
            g.fill({ color: 0x000000, alpha: 0.25 });
        },
        [layout],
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
                const width = Math.max(16, view.actor.size);
                const ratio = Math.min(1, Math.max(0, view.life / view.actor.maxLife));
                const x = view.x - width / 2;
                const y = view.y - view.actor.size / 2 - 6;
                g.rect(x, y, width, 3).fill({ color: 0x000000, alpha: 0.7 });
                g.rect(x, y, width * ratio, 3).fill(lifeColor(ratio));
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
    const background = useTexture(asset("background/fight.png"));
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
        <div id="fight-replay" role="dialog" aria-label="Fight replay">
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
                    {finished ? "Replay" : playing ? "Pause" : "Play"}
                </button>
                <button
                    disabled={nextEvent >= total}
                    onClick={() => {
                        setT(eventStart(timeline, nextEvent));
                        setPlaying(false);
                    }}
                >
                    Next step
                </button>
                <button
                    onClick={() => {
                        setT(eventStart(timeline, total));
                        setPlaying(false);
                    }}
                >
                    Skip to the end
                </button>
                <span className="replay-speed" role="group" aria-label="Speed">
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
                <span className="replay-step">
                    Step {step} / {total}
                </span>
                <button className="close-replay" onClick={onClose}>
                    Close
                </button>
            </div>
        </div>
    );
}
