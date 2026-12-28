import { Application, useTick } from "@pixi/react";
import { GlowFilter } from "pixi-filters";
import { Rectangle, Texture, TextStyle, type FederatedPointerEvent, type Graphics, type Sprite } from "pixi.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@skywar/common";
import {
    buildingFootprint,
    buildingSize,
    constructionName,
    isBuildingType,
    ISLAND_GRID_MAX,
    Tile,
    tileAt,
    BuildingType,
    type DataConstruct,
    type IslandInfo,
    type PlacedBuilding,
    type Ruin,
} from "@skywar/common";
import { asset, useTexture } from "../assets.ts";
import { cssColor, playerColor } from "../colors.ts";
import { UI_FONT } from "../fonts.ts";
import { useStageSize, type StageSize } from "../frameFit.ts";
import { useGame } from "../gameContext.ts";
import { useHint } from "../hint.ts";
import { useClock } from "../hooks/useClock.ts";
import { usePolling } from "../hooks/usePolling.ts";
import { PHONE_BARS, PHONE_TOP, clampPan } from "../isleCamera.ts";
import { islandDrawOrder } from "../isleDepth.ts";
import { clearUnderBuildings, terrainSprites, tileKey } from "../isleTerrain.ts";
import { edgePoint, islandLinks, LINK_NEAR_DISTANCE } from "../links.ts";
import { gamePhase, isFreeIsland, townhallAnchor } from "../phase.ts";
import { remote } from "../remote.ts";
import { constructionProgress } from "../time.ts";
import { BuildingPanel } from "./BuildingPanel.tsx";
import { IslandInfoPanel } from "./IslandInfoPanel.tsx";
import { IslandMemory } from "./IslandMemory.tsx";
import { TerrainRun, useTerrainLooks } from "./IsleTerrain.tsx";
import { TILE_H, TILE_W, pixelToTileCoord, tileToPixelCoord } from "./iso.ts";
import { StageResize } from "./PixiViewport.tsx";

/** The original's stage, in the frame */
const FRAME_WIDTH = 800;
const FRAME_HEIGHT = 500;
/** On a phone: how far a finger moves before it drags the island instead of tapping a tile */
const TAP_SLOP = 8;
/**
 * Offset of the island grid inside the stage: the top-left corner of tile (0, 0)'s diamond. Isle.hx getX and
 * getY put the tile's centre at ((800 - 243) / 2, -160); the diamond's corner is 30 px left and 16 px up.
 */
const ORIGIN = { x: 249, y: -176 };

/** Where the island's middle is, in the original's stage (measured on the drawn island) */
const ISLE_CENTER = { x: 296, y: 250 };

/** The island is never drawn smaller than this fraction of its own size */
const MIN_ISLE_SCALE = 0.85;

/** How far two fingers can zoom the island on a phone, as a multiple of the size that fits */
export const MIN_ZOOM = 0.6;
export const MAX_ZOOM = 2;

/**
 * @returns the pan that keeps the point of the island under `focus` (window pixels) where it is when the island is drawn
 * at `zoom` instead of `from`: the zoom of a pinch is around the fingers, not around the island's middle
 */
export function panForZoom(stage: StageSize, pan: Tilepos, from: number, zoom: number, focus: Tilepos): Tilepos {
    const before = gridOrigin(stage, pan, from);
    const ratio = zoom / from;
    const wanted = { x: focus.x - (focus.x - before.x) * ratio, y: focus.y - (focus.y - before.y) * ratio };
    const base = gridOrigin(stage, { x: 0, y: 0 }, zoom);
    return { x: wanted.x - base.x, y: wanted.y - base.y };
}

/** @returns by how much the island is drawn: its own size, less where the room between the bars is smaller than the original's stage */
function isleScale(stage: StageSize): number {
    if (!stage.phone) return 1;
    const fit = Math.min(stage.width / FRAME_WIDTH, (stage.height - PHONE_BARS) / FRAME_HEIGHT);
    return Math.min(1, Math.max(MIN_ISLE_SCALE, fit));
}

/**
 * Where the grid stands: as in the frame, or on a phone the frame's middle at the window's middle (the island scaled
 * around it), moved by the finger's drag
 */
function gridOrigin(stage: StageSize, pan: Tilepos, zoom = 1): Tilepos {
    if (!stage.phone) return ORIGIN;
    const scale = isleScale(stage) * zoom;
    // the island's middle, which is not the frame's: the original leaves room for the board on the right
    return {
        x: stage.width / 2 + (ORIGIN.x - ISLE_CENTER.x) * scale + pan.x,
        y: (stage.height - PHONE_BARS) / 2 + PHONE_TOP + (ORIGIN.y - ISLE_CENTER.y) * scale + pan.y,
    };
}
/** Show tile outlines and coordinates */
const DEBUG = import.meta.env.VITE_DEBUG_ISLAND === "1";

interface Tilepos {
    x: number;
    y: number;
}

/** mcDalleSelection (base.swf): its 41 frames side by side, played at the SWF's 40 frames a second */
const SELECTION_FRAMES = 41;
const SELECTION_FRAME_W = 72;
const SELECTION_FRAME_H = 43;
const SELECTION_FRAME_MS = 1000 / 40;

/**
 * The glowing diamond on the hovered or selected tile, blended in add mode and centred on the tile, as Isle.hx
 * rOverDalle attaches it on the tile's own clip
 */
function TileSelection({ x, y }: { x: number; y: number }) {
    const strip = useTexture(asset("island/selection.png"));
    const frames = useMemo(
        () =>
            strip === Texture.EMPTY
                ? [Texture.EMPTY]
                : Array.from(
                      { length: SELECTION_FRAMES },
                      (_, i) =>
                          new Texture({
                              source: strip.source,
                              frame: new Rectangle(i * SELECTION_FRAME_W, 0, SELECTION_FRAME_W, SELECTION_FRAME_H),
                          }),
                  ),
        [strip],
    );
    useEffect(
        () => () => {
            for (const frame of frames) if (frame !== Texture.EMPTY) frame.destroy();
        },
        [frames],
    );
    const ref = useRef<Sprite>(null);
    const elapsed = useRef(0);
    useTick((ticker) => {
        elapsed.current += ticker.deltaMS;
        const frame = frames[Math.floor(elapsed.current / SELECTION_FRAME_MS) % frames.length];
        if (ref.current && frame) ref.current.texture = frame;
    });
    const p = tileToPixelCoord(x, y);
    return (
        <pixiSprite
            ref={ref}
            texture={frames[0] ?? Texture.EMPTY}
            x={p.x + TILE_W / 2}
            y={p.y + TILE_H / 2}
            anchor={0.5}
            blendMode="add"
        />
    );
}

/** The townhall the player is placing (Isle.hx showGhost: _alpha 60) */
const GHOST_ALPHA = 0.6;

/** Ruins are their building's sprite, darkened (there is no ruin sprite in the assets) */
const RUIN_TINT = 0x3a3a3a;
const RUIN_ALPHA = 0.7;

/** The white glows of the hovered building (Isle.hx rOverBat: Filt.glow(bat, 3, 4) and Filt.glow(bat, 12, 1)) */
const HOVER_GLOW = [
    new GlowFilter({ distance: 3, outerStrength: 4, color: 0xffffff, quality: 0.3 }),
    new GlowFilter({ distance: 12, outerStrength: 1, color: 0xffffff, quality: 0.3 }),
];

function TextureSprite({
    url,
    x,
    y,
    tint,
    alpha,
    glow = false,
}: {
    url: string;
    x: number;
    y: number;
    tint?: number;
    alpha?: number;
    glow?: boolean;
}) {
    const texture = useTexture(url);
    return (
        <pixiSprite
            texture={texture}
            x={x}
            y={y}
            tint={tint ?? 0xffffff}
            alpha={alpha ?? 1}
            filters={glow ? HOVER_GLOW : []}
        />
    );
}

function Bar({ x, y, width, color, alpha }: { x: number; y: number; width: number; color: number; alpha: number }) {
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            g.rect(0, 0, width, 5).fill({ color, alpha });
        },
        [width, color, alpha],
    );
    return <pixiGraphics x={x} y={y} draw={draw} />;
}

/**
 * How far above its tile's diamond a building's sprite starts: mcBuilding's shapes stand 84.5 px (1×1) or
 * 98.5 px (2×2, on its front tile) above the tile's centre; a building in progress is its smc, 34.5 px up
 */
function buildingDy(big: boolean, built: boolean): number {
    if (!big) return -68;
    return built ? -67 : -66;
}

/** The building's name over its life bar (mcBatLifeBar _field: Verdana bold 10, white, with a thin black glow) */
const lifeNameStyle = new TextStyle({
    fill: 0xffffff,
    fontSize: 10,
    fontWeight: "bold",
    fontFamily: UI_FONT,
    align: "center",
    stroke: { color: 0x000000, width: 2 },
});

/** @returns the colour of a building's life bar (Isle.hx showLifeBar) */
function buildingLifeColor(ratio: number): number {
    if (ratio < 0.2) return 0xff0000;
    if (ratio < 0.5) return 0xff8800;
    if (ratio < 1) return 0xffff00;
    return 0x00ff00;
}

/**
 * The hovered building's name and life, centred on (x, y): the top of the bar (mcBatLifeBar, from Isle.hx
 * showLifeBar). A dark 40×8 box, a 36×4 bar in it, the name above.
 */
function LifeBar({ x, y, name, ratio }: { x: number; y: number; name: string; ratio: number }) {
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            g.rect(-20, 0, 40, 8).fill({ color: 0x000000, alpha: 0.75 });
            g.rect(-18, 2, 36 * ratio, 4).fill(buildingLifeColor(ratio));
        },
        [ratio],
    );
    return (
        <pixiContainer x={x} y={y}>
            <pixiGraphics draw={draw} />
            {/* the field is 149 px wide from x = -72.7, its glyphs 2 px inside, from y = -14.3 */}
            <pixiText text={name} x={1.8} y={-12.3} anchor={{ x: 0.5, y: 0 }} style={lifeNameStyle} />
        </pixiContainer>
    );
}

/** How far above the centre of its front tile a building's life bar is: 24 px higher for a 2×2 */
const LIFE_BAR_DY = -46;
const BIG_LIFE_BAR_DY = -24;

function Building({
    x,
    y,
    type,
    progress,
    ruin,
    glow,
    life,
    maxLife,
}: {
    x: number;
    y: number;
    type: BuildingType;
    progress: number;
    ruin: boolean;
    /** The building is hovered: it glows and shows its life */
    glow: boolean;
    life: number;
    maxLife: number;
}) {
    const big = buildingSize(type) === 2;
    if (ruin) {
        return (
            <TextureSprite
                url={asset(`island/buildings/${type}.png`)}
                x={x}
                y={y + buildingDy(big, true)}
                tint={RUIN_TINT}
                alpha={RUIN_ALPHA}
            />
        );
    }
    let spriteName: string = type;
    if (progress < 1) {
        spriteName = (progress === 0 ? "planned_" : "progress_") + (big ? "2x2" : "1x1");
    }
    const barWidth = 25;
    const barX = (big ? TILE_W : TILE_W / 2) - barWidth / 2;
    return (
        <>
            <TextureSprite
                url={asset(`island/buildings/${spriteName}.png`)}
                glow={glow}
                x={x}
                y={y + buildingDy(big, progress >= 1)}
            />
            {progress > 0 && progress < 1 && (
                <>
                    <Bar x={x + barX} y={y} width={barWidth} color={0x555555} alpha={0.8} />
                    <Bar x={x + barX} y={y} width={barWidth * progress} color={0x00ff00} alpha={1} />
                </>
            )}
            {glow && maxLife > 0 && (
                // on the centre of the front tile, which is (x+1, y) for a 2×2
                <LifeBar
                    x={x + (big ? TILE_W : TILE_W / 2)}
                    y={y + (big ? TILE_H : TILE_H / 2) + LIFE_BAR_DY + (big ? BIG_LIFE_BAR_DY : 0)}
                    name={constructionName(type)}
                    ratio={Math.min(1, Math.max(0, life / maxLife))}
                />
            )}
        </>
    );
}

function DebugLayer({ grid }: { grid: Tile[][] }) {
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            for (let x = 0; x < ISLAND_GRID_MAX; x++) {
                for (let y = 0; y < ISLAND_GRID_MAX; y++) {
                    if (tileAt(grid, x, y) === Tile.EMPTY) continue;
                    const p = tileToPixelCoord(x, y);
                    g.poly([
                        p.x + TILE_W / 2,
                        p.y,
                        p.x + TILE_W,
                        p.y + TILE_H / 2,
                        p.x + TILE_W / 2,
                        p.y + TILE_H,
                        p.x,
                        p.y + TILE_H / 2,
                    ]).stroke({ width: 1, color: 0xff0000 });
                }
            }
        },
        [grid],
    );
    return <pixiGraphics draw={draw} />;
}

/**
 * @returns `value` as it was when `key` last changed: a value rebuilt on every render keeps its identity while
 * what it stands for stays the same
 */
function useStableBy<T>(value: T, key: string): T {
    const [kept, setKept] = useState({ key, value });
    if (kept.key !== key) {
        setKept({ key, value });
        return value;
    }
    return kept.value;
}

function IslandRenderer({
    islandId,
    grid,
    placedBuildings,
    ruins,
    yard,
    selected,
    selectionOnTop,
    townhallGhost = false,
    onTileClick,
}: {
    islandId: number;
    grid: Tile[][];
    placedBuildings: PlacedBuilding[];
    ruins: Ruin[];
    yard: DataConstruct[];
    /** The empty tile the build menu is open for */
    selected: Tilepos | null;
    /** Draw the selection over the buildings instead of under them (a change from the original) */
    selectionOnTop: boolean;
    /** The player picks where their townhall stands: it follows the mouse, half see-through (Isle.hx showGhost) */
    townhallGhost?: boolean;
    onTileClick: (x: number, y: number) => void;
}) {
    const [hovered, setHovered] = useState<Tilepos | null>(null);
    const stage = useStageSize();
    // On a phone: how far the finger has moved the island, and the press that may become a tap or a drag
    const [pan, setPan] = useState<Tilepos>({ x: 0, y: 0 });
    const press = useRef<{ from: Tilepos; pan: Tilepos; tile: Tilepos | null; dragging: boolean } | null>(null);
    // On a phone, two fingers zoom it, around the middle of the fingers
    const [zoom, setZoom] = useState(1);
    const fingers = useRef(new Map<number, Tilepos>());
    const pinch = useRef<{ distance: number; zoom: number; pan: Tilepos } | null>(null);
    const origin = gridOrigin(stage, pan, zoom);
    const scale = isleScale(stage) * zoom;
    const hitArea = new Rectangle(-origin.x / scale, -origin.y / scale, stage.width / scale, stage.height / scale);

    const background = useTexture(asset("background/island.jpg"));

    // Ruins, buildings and planned constructions
    const buildings = useMemo(() => {
        const items = [
            ...ruins.map((r) => ({
                key: `r${r.x}x${r.y}`,
                x: r.x,
                y: r.y,
                type: r.type,
                progress: 1,
                ruin: true,
                life: 0,
                maxLife: 0,
            })),
            ...placedBuildings.map((b) => ({
                key: `b${b.id}`,
                x: b.x,
                y: b.y,
                type: b.type,
                progress: b.progress,
                ruin: false,
                life: b.life,
                maxLife: b.maxLife,
            })),
            ...yard.flatMap((c, i) =>
                c.x !== undefined && c.y !== undefined && isBuildingType(c.type)
                    ? [{ key: `q${i}`, x: c.x, y: c.y, type: c.type, progress: 0, ruin: false, life: 0, maxLife: 0 }]
                    : [],
            ),
        ];
        return items.map((item) => ({ ...item, big: buildingSize(item.type) === 2 }));
    }, [ruins, placedBuildings, yard]);

    // Where the buildings stand: kept while it stays the same, so that the cached ground is not drawn again when
    // only a building's progress or life changes
    const layout = useStableBy(
        buildings.map(({ key, x, y, big }) => ({ key, x, y, big })),
        buildings.map((b) => `${b.key}@${tileKey(b.x, b.y)}${b.big ? "+" : ""}`).join(" "),
    );
    const current = new Map(buildings.map((b) => [b.key, b]));

    // The ground, with plain grass under the buildings (Isle.hx installBld)
    const allTerrain = useMemo(() => terrainSprites(grid, islandId), [grid, islandId]);
    const terrain = useMemo(() => {
        const covered = new Set(
            layout.flatMap((b) => buildingFootprint(b.x, b.y, b.big ? 2 : 1).map((t) => tileKey(t.x, t.y))),
        );
        return clearUnderBuildings(allTerrain, covered);
    }, [allTerrain, layout]);
    const look = useTerrainLooks(terrain);

    const tileUnder = (e: FederatedPointerEvent): Tilepos | null => {
        const local = e.getLocalPosition(e.currentTarget);
        const t = pixelToTileCoord(local.x, local.y);
        return tileAt(grid, t.x, t.y) !== Tile.EMPTY ? t : null;
    };

    // A hovered building glows; a hovered empty tile shows the selection, which stays on the selected tile while
    // its build menu is open (Isle.hx rOverBat, rOverDalle)
    const hoveredBuilding = hovered
        ? buildings.find(
              (b) =>
                  !b.ruin &&
                  buildingFootprint(b.x, b.y, b.big ? 2 : 1).some((t) => t.x === hovered.x && t.y === hovered.y),
          )
        : undefined;
    const ghostAt = townhallGhost && hovered ? townhallAnchor(grid, hovered.x, hovered.y) : null;
    const ghostPos = ghostAt && tileToPixelCoord(ghostAt.x, ghostAt.y);
    const marked = [selected, hoveredBuilding || townhallGhost ? null : hovered].filter(
        (t, i, all): t is Tilepos => t !== null && all.findIndex((o) => o?.x === t.x && o.y === t.y) === i,
    );
    // Every tile's ground, building and selection, in the original's depth order (isleDepth.ts)
    const markedTiles = useStableBy(marked, marked.map((t) => tileKey(t.x, t.y)).join(" "));
    const items = useMemo(
        () => islandDrawOrder(terrain, layout, markedTiles, selectionOnTop),
        [terrain, layout, markedTiles, selectionOnTop],
    );

    return (
        <Application width={stage.width} height={stage.height}>
            <StageResize width={stage.width} height={stage.height} />
            <pixiSprite
                texture={background}
                anchor={0.5}
                x={stage.width / 2}
                y={stage.height / 2}
                scale={Math.max(stage.width / FRAME_WIDTH, stage.height / FRAME_HEIGHT)}
            />
            <pixiContainer
                x={origin.x}
                y={origin.y}
                scale={scale}
                eventMode="static"
                hitArea={hitArea}
                cursor={hovered ? "pointer" : "default"}
                onPointerMove={(e: FederatedPointerEvent) => {
                    if (fingers.current.has(e.pointerId)) {
                        fingers.current.set(e.pointerId, { x: e.global.x, y: e.global.y });
                        const [a, b] = [...fingers.current.values()];
                        if (pinch.current && a && b) {
                            const start = pinch.current;
                            const next = Math.min(
                                MAX_ZOOM,
                                Math.max(MIN_ZOOM, (start.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / start.distance),
                            );
                            setZoom(next);
                            setPan(
                                clampPan(
                                    stage,
                                    panForZoom(stage, start.pan, start.zoom, next, {
                                        x: (a.x + b.x) / 2,
                                        y: (a.y + b.y) / 2,
                                    }),
                                ),
                            );
                            return;
                        }
                    }
                    if (press.current) {
                        const { from, pan: start } = press.current;
                        const dx = e.global.x - from.x;
                        const dy = e.global.y - from.y;
                        if (press.current.dragging || Math.hypot(dx, dy) > TAP_SLOP) {
                            press.current.dragging = true;
                            setPan(clampPan(stage, { x: start.x + dx, y: start.y + dy }));
                        }
                        return;
                    }
                    const t = tileUnder(e);
                    if (t?.x !== hovered?.x || t?.y !== hovered?.y) setHovered(t);
                }}
                onPointerLeave={() => {
                    setHovered(null);
                }}
                onPointerDown={(e: FederatedPointerEvent) => {
                    const t = tileUnder(e);
                    if (!stage.phone) {
                        if (t) onTileClick(t.x, t.y);
                        return;
                    }
                    if (e.pointerType === "touch") {
                        fingers.current.set(e.pointerId, { x: e.global.x, y: e.global.y });
                        if (fingers.current.size === 2) {
                            // A second finger: a pinch, neither a tap nor a drag
                            const [a, b] = [...fingers.current.values()];
                            press.current = null;
                            if (a && b) {
                                pinch.current = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), zoom, pan };
                            }
                            return;
                        }
                        if (fingers.current.size > 2) return;
                    }
                    // A finger either taps a tile or drags the island: told apart when it lifts
                    press.current = { from: { x: e.global.x, y: e.global.y }, pan, tile: t, dragging: false };
                }}
                onPointerUp={(e: FederatedPointerEvent) => {
                    fingers.current.delete(e.pointerId);
                    pinch.current = null;
                    const done = press.current;
                    press.current = null;
                    if (done && !done.dragging && done.tile) onTileClick(done.tile.x, done.tile.y);
                }}
                onPointerUpOutside={(e: FederatedPointerEvent) => {
                    fingers.current.delete(e.pointerId);
                    pinch.current = null;
                    press.current = null;
                }}
                onPointerCancel={(e: FederatedPointerEvent) => {
                    fingers.current.delete(e.pointerId);
                    pinch.current = null;
                    press.current = null;
                }}
            >
                {items.map((item) => {
                    switch (item.kind) {
                        case "terrain": {
                            const first = item.sprites[0]?.tile;
                            if (!look || !first) return null;
                            return (
                                <TerrainRun key={`t${tileKey(first.x, first.y)}`} sprites={item.sprites} look={look} />
                            );
                        }
                        case "selection":
                            return <TileSelection key={`s${tileKey(item.x, item.y)}`} x={item.x} y={item.y} />;
                        case "building": {
                            const b = current.get(item.building.key);
                            if (!b) return null;
                            const p = tileToPixelCoord(b.x, b.y);
                            return (
                                <Building
                                    key={b.key}
                                    x={p.x}
                                    y={p.y}
                                    type={b.type}
                                    progress={b.progress}
                                    ruin={b.ruin}
                                    glow={b === hoveredBuilding}
                                    life={b.life}
                                    maxLife={b.maxLife}
                                />
                            );
                        }
                    }
                })}
                {ghostPos && (
                    <TextureSprite
                        url={asset(`island/buildings/${BuildingType.TOWNHALL}.png`)}
                        x={ghostPos.x}
                        y={ghostPos.y + buildingDy(true, true)}
                        alpha={GHOST_ALPHA}
                    />
                )}
                {DEBUG && <DebugLayer grid={grid} />}
            </pixiContainer>
        </Application>
    );
}

/** A building of the island, finished, under construction or only queued */
interface IslandBuilding {
    type: BuildingType;
    x: number;
    y: number;
    progress: number;
    life: number;
    maxLife: number;
}

/**
 * @returns the building covering a tile, if any: placed (finished or under construction) or queued in the yard
 */
function buildingOnTile(island: IslandInfo, x: number, y: number): IslandBuilding | null {
    const covers = (b: { type: BuildingType; x: number; y: number }) =>
        buildingFootprint(b.x, b.y, buildingSize(b.type)).some((t) => t.x === x && t.y === y);
    const placed = island.attributes.placedBuildings.find(covers);
    if (placed) return placed;
    for (const c of island.attributes.yard) {
        if (c.x === undefined || c.y === undefined || !isBuildingType(c.type) || c.started) continue;
        const queued = { type: c.type, x: c.x, y: c.y };
        if (covers(queued)) return { ...queued, progress: 0, life: 0, maxLife: 0 };
    }
    return null;
}

/** The part of the screen left of the info panel and above the bottom bar, where the links go */
const LINK_AREA = { width: 557, height: 445, margin: 24 };
/** An arrow to an island nearby, named in its hint */
function IslandLink({
    name,
    near,
    style,
    onClick,
}: {
    name: string;
    near: boolean;
    style: React.CSSProperties;
    onClick: () => void;
}) {
    const { t } = useTranslation("client");
    const hint = useHint(name);
    return (
        <button
            className={near ? "island-link near" : "island-link"}
            aria-label={t("island.goTo", { name })}
            style={style}
            {...hint}
            onClick={onClick}
        >
            ➤
        </button>
    );
}

/**
 * Arrows at the edge of the screen towards the islands nearby, in their owner's colour
 * (archive/client/jeu/src/inter/Isle.hx attachLinks)
 */
function IslandLinks({ islandId }: { islandId: number }) {
    const { gameInfo, settings, setIslandId } = useGame();
    const { t } = useTranslation("client");
    const stage = useStageSize();
    const halfWidth = (stage.phone ? stage.width : LINK_AREA.width) / 2;
    const halfHeight = (stage.phone ? stage.height - PHONE_BARS : LINK_AREA.height) / 2;
    return (
        <nav className="island-links" aria-label={t("island.nearby")}>
            {islandLinks(gameInfo, islandId, settings).map(({ island, distance, angle }) => {
                const { x, y } = edgePoint(angle, halfWidth - LINK_AREA.margin, halfHeight - LINK_AREA.margin);
                return (
                    <IslandLink
                        key={island.id}
                        name={island.attributes.name}
                        near={distance < LINK_NEAR_DISTANCE}
                        style={{
                            left: halfWidth + x,
                            top: halfHeight + y,
                            color: cssColor(playerColor(island.attributes.owner?.id)),
                            transform: `translate(-50%, -50%) rotate(${angle.toString()}rad)`,
                        }}
                        onClick={() => {
                            setIslandId(Number(island.id));
                        }}
                    />
                );
            })}
        </nav>
    );
}

/** What the player clicked on the island: an empty tile to build on, or a building */
type Selection = { kind: "tile"; x: number; y: number } | { kind: "building"; x: number; y: number };

export function IsleScreen({ islandId }: { islandId: number }) {
    const { gameInfo, refreshGame, notify, revision, pollIntervalMs, settings } = useGame();
    const { t } = useTranslation("client");
    const [islandInfo, setIslandInfo] = useState<IslandInfo | null>(null);
    const [selection, setSelection] = useState<Selection | null>(null);
    // On a phone, the board is a drawer that the handle opens; a tile or a building opens it too
    const stage = useStageSize();
    const [boardOpen, setBoardOpen] = useState(false);

    const refreshIsland = usePolling(
        async (signal) => {
            setIslandInfo(await remote.getIslandInfo(islandId, signal));
        },
        pollIntervalMs,
        [islandId, revision],
    );

    async function order(send: () => Promise<void>) {
        try {
            await send();
        } catch (err) {
            notify(err instanceof ApiError ? err.message : t("error.unreachable"));
        }
        refreshIsland();
        refreshGame();
    }

    // The building at the head of the yard: its bar moves on between ticks, as the yard's does
    const head = islandInfo?.attributes.yard[0];
    const growing = head?.started && !head.paused && head.x !== undefined ? head : undefined;
    const now = useClock(1000, growing !== undefined);
    const placedBuildings = useMemo(() => {
        const placed = islandInfo?.attributes.placedBuildings ?? [];
        if (!growing) return placed;
        const progress = Math.max(0.01, constructionProgress(gameInfo, growing, now));
        return placed.map((b) => (b.x === growing.x && b.y === growing.y && b.progress < 1 ? { ...b, progress } : b));
    }, [islandInfo, growing, gameInfo, now]);

    if (!islandInfo) {
        return <div className="screen" id="isle-screen" />;
    }

    const { grid, yard } = islandInfo.attributes;
    const selectedBuilding =
        selection?.kind === "building" ? buildingOnTile(islandInfo, selection.x, selection.y) : null;
    const closeSelection = () => {
        setSelection(null);
    };
    // Before the game, on a free island: a click puts the player's townhall there (Isle.hx placePalace)
    const settling = gamePhase(gameInfo) === "install" && isFreeIsland(islandInfo);

    return (
        <div className="screen" id="isle-screen">
            <IslandRenderer
                islandId={islandId}
                grid={grid}
                placedBuildings={placedBuildings}
                ruins={islandInfo.attributes.ruins}
                yard={yard.filter((c) => !c.started)}
                selected={selection?.kind === "tile" ? selection : null}
                selectionOnTop={settings.selectionOnTop}
                townhallGhost={settling}
                onTileClick={(x, y) => {
                    if (settling) {
                        const anchor = townhallAnchor(grid, x, y);
                        if (anchor) void order(() => remote.settle({ islandId, ...anchor }));
                        return;
                    }
                    const building = buildingOnTile(islandInfo, x, y);
                    setSelection(
                        building ? { kind: "building", x: building.x, y: building.y } : { kind: "tile", x, y },
                    );
                }}
            />
            <IslandLinks islandId={islandId} />
            <IslandMemory seenAt={islandInfo.attributes.seenAt} />
            {/*
                closes the building details or the build menu on a click outside them, as the original mcBackBut
                (Inter.attachBackBut, from pan/Building.hx and pan/ConstructBuilding.hx). It closes on the press, not the
                click: a tap that opened it is followed by the browser's own mouse events, whose click would land on it
            */}
            {selection && <div className="back-button" onPointerDown={closeSelection} />}
            {stage.phone && (
                <button
                    className="board-handle"
                    aria-expanded={boardOpen || selection !== null}
                    onClick={() => {
                        setSelection(null);
                        setBoardOpen((was) => !was);
                    }}
                >
                    {t("overlay.board")}
                </button>
            )}
            <IslandInfoPanel
                open={boardOpen || selection !== null}
                islandInfo={islandInfo}
                settling={settling}
                showBuildingSelector={selection?.kind === "tile"}
                selectedTile={selection ? tileAt(grid, selection.x, selection.y) : undefined}
                buildingDetail={
                    selectedBuilding && (
                        <BuildingPanel
                            {...selectedBuilding}
                            own={islandInfo.attributes.owner?.id === gameInfo.attributes.playerId}
                            onDemolish={() => {
                                closeSelection();
                                void order(() =>
                                    remote.demolish({ islandId, x: selectedBuilding.x, y: selectedBuilding.y }),
                                );
                            }}
                            onCancel={() => {
                                closeSelection();
                                const item = yard.find((c) => c.x === selectedBuilding.x && c.y === selectedBuilding.y);
                                if (item) void order(() => remote.cancelProduction({ islandId, id: item.id }));
                            }}
                        />
                    )
                }
                onBuildingSelected={(type) => {
                    if (selection?.kind !== "tile") return;
                    closeSelection();
                    if (!type) return;
                    const { x, y } = selection;
                    void order(() => remote.sendBuild({ kind: "building", islandId, type, x, y }));
                }}
                onShipSelected={(type, count) => {
                    void order(() => remote.sendBuild({ kind: "ship", islandId, type, count }));
                }}
                onCancel={(id, group) => {
                    void order(() => remote.cancelProduction({ islandId, id, group }));
                }}
                onSwap={(id, destId) => {
                    void order(() => remote.swapProduction({ islandId, id, destId }));
                }}
            />
        </div>
    );
}
