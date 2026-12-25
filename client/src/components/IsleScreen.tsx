import { Application } from "@pixi/react";
import { Rectangle, type FederatedPointerEvent, type Graphics } from "pixi.js";
import { useCallback, useMemo, useState } from "react";
import {
    buildingFootprint,
    buildingSize,
    isBuildingType,
    ISLAND_GRID_MAX,
    Tile,
    tileAt,
    type BuildingType,
    type DataConstruct,
    type IslandInfo,
    type PlacedBuilding,
    type Ruin,
} from "@skywar/common";
import { asset, useTexture } from "../assets.ts";
import { cssColor, playerColor } from "../colors.ts";
import { useGame } from "../gameContext.ts";
import { useHint } from "../hint.ts";
import { usePolling } from "../hooks/usePolling.ts";
import { edgePoint, islandLinks, LINK_NEAR_DISTANCE } from "../links.ts";
import { ApiError, remote } from "../remote.ts";
import { BuildingPanel } from "./BuildingPanel.tsx";
import { IslandInfoPanel } from "./IslandInfoPanel.tsx";
import { IsleTerrain } from "./IsleTerrain.tsx";
import { TILE_H, TILE_W, compareBuildingDepth, pixelToTileCoord, tileToPixelCoord } from "./iso.ts";

const STAGE_WIDTH = 800;
const STAGE_HEIGHT = 500;
/**
 * Offset of the island grid inside the stage: the top-left corner of tile (0, 0)'s diamond. Isle.hx getX and
 * getY put the tile's centre at ((800 - 243) / 2, -160); the diamond's corner is 30 px left and 16 px up.
 */
const ORIGIN = { x: 249, y: -176 };
/** The whole stage, in grid container coordinates */
const HIT_AREA = new Rectangle(-ORIGIN.x, -ORIGIN.y, STAGE_WIDTH, STAGE_HEIGHT);
/** Show tile outlines and coordinates */
const DEBUG = import.meta.env.VITE_DEBUG_ISLAND === "1";

interface Tilepos {
    x: number;
    y: number;
}

function drawDiamond(g: Graphics) {
    g.poly([TILE_W / 2, 0, TILE_W, TILE_H / 2, TILE_W / 2, TILE_H, 0, TILE_H / 2]);
}

/** Ruins are their building's sprite, darkened (there is no ruin sprite in the assets) */
const RUIN_TINT = 0x3a3a3a;
const RUIN_ALPHA = 0.7;

function TextureSprite({
    url,
    x,
    y,
    tint,
    alpha,
}: {
    url: string;
    x: number;
    y: number;
    tint?: number;
    alpha?: number;
}) {
    const texture = useTexture(url);
    return <pixiSprite texture={texture} x={x} y={y} tint={tint ?? 0xffffff} alpha={alpha ?? 1} />;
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

function Building({
    x,
    y,
    type,
    progress,
    ruin,
}: {
    x: number;
    y: number;
    type: BuildingType;
    progress: number;
    ruin: boolean;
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
                x={x}
                y={y + buildingDy(big, progress >= 1)}
            />
            {progress > 0 && progress < 1 && (
                <>
                    <Bar x={x + barX} y={y} width={barWidth} color={0x555555} alpha={0.8} />
                    <Bar x={x + barX} y={y} width={barWidth * progress} color={0x00ff00} alpha={1} />
                </>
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

function IslandRenderer({
    islandId,
    grid,
    placedBuildings,
    ruins,
    yard,
    onTileClick,
}: {
    islandId: number;
    grid: Tile[][];
    placedBuildings: PlacedBuilding[];
    ruins: Ruin[];
    yard: DataConstruct[];
    onTileClick: (x: number, y: number) => void;
}) {
    const [hovered, setHovered] = useState<Tilepos | null>(null);

    const background = useTexture(asset("background/island.jpg"));

    const drawHover = useCallback((g: Graphics) => {
        g.clear();
        drawDiamond(g);
        g.fill({ color: 0xffffff, alpha: 0.2 });
    }, []);

    // Ruins, buildings and planned constructions, drawn back to front
    const buildings = useMemo(() => {
        const items = [
            ...ruins.map((r) => ({ key: `r${r.x}x${r.y}`, x: r.x, y: r.y, type: r.type, progress: 1, ruin: true })),
            ...placedBuildings.map((b) => ({
                key: `b${b.id}`,
                x: b.x,
                y: b.y,
                type: b.type,
                progress: b.progress,
                ruin: false,
            })),
            ...yard.flatMap((c, i) =>
                c.x !== undefined && c.y !== undefined && isBuildingType(c.type)
                    ? [{ key: `q${i}`, x: c.x, y: c.y, type: c.type, progress: 0, ruin: false }]
                    : [],
            ),
        ];
        return items.map((item) => ({ ...item, big: buildingSize(item.type) === 2 })).sort(compareBuildingDepth);
    }, [ruins, placedBuildings, yard]);

    const tileUnder = (e: FederatedPointerEvent): Tilepos | null => {
        const local = e.getLocalPosition(e.currentTarget);
        const t = pixelToTileCoord(local.x, local.y);
        return tileAt(grid, t.x, t.y) !== Tile.EMPTY ? t : null;
    };

    const hoverPixel = hovered ? tileToPixelCoord(hovered.x, hovered.y) : null;

    return (
        <Application width={STAGE_WIDTH} height={STAGE_HEIGHT}>
            <pixiSprite texture={background} />
            <pixiContainer
                x={ORIGIN.x}
                y={ORIGIN.y}
                eventMode="static"
                hitArea={HIT_AREA}
                cursor={hovered ? "pointer" : "default"}
                onPointerMove={(e: FederatedPointerEvent) => {
                    const t = tileUnder(e);
                    if (t?.x !== hovered?.x || t?.y !== hovered?.y) setHovered(t);
                }}
                onPointerLeave={() => {
                    setHovered(null);
                }}
                onPointerDown={(e: FederatedPointerEvent) => {
                    const t = tileUnder(e);
                    if (t) onTileClick(t.x, t.y);
                }}
            >
                <IsleTerrain grid={grid} seed={islandId} />
                {buildings.map((b) => {
                    const p = tileToPixelCoord(b.x, b.y);
                    return <Building key={b.key} x={p.x} y={p.y} type={b.type} progress={b.progress} ruin={b.ruin} />;
                })}
                {DEBUG && <DebugLayer grid={grid} />}
                {hoverPixel && <pixiGraphics x={hoverPixel.x} y={hoverPixel.y} draw={drawHover} />}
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
    const hint = useHint(name);
    return (
        <button
            className={near ? "island-link near" : "island-link"}
            aria-label={`Go to ${name}`}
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
    const halfWidth = LINK_AREA.width / 2;
    const halfHeight = LINK_AREA.height / 2;
    return (
        <nav className="island-links" aria-label="Islands nearby">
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
    const { gameInfo, refreshGame, notify, revision, pollIntervalMs } = useGame();
    const [islandInfo, setIslandInfo] = useState<IslandInfo | null>(null);
    const [selection, setSelection] = useState<Selection | null>(null);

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
            notify(err instanceof ApiError ? err.message : "Cannot reach the server");
        }
        refreshIsland();
        refreshGame();
    }

    if (!islandInfo) {
        return <div className="screen" id="isle-screen" />;
    }

    const { grid, yard } = islandInfo.attributes;
    const selectedBuilding =
        selection?.kind === "building" ? buildingOnTile(islandInfo, selection.x, selection.y) : null;
    const closeSelection = () => {
        setSelection(null);
    };

    return (
        <div className="screen" id="isle-screen">
            <IslandRenderer
                islandId={islandId}
                grid={grid}
                placedBuildings={islandInfo.attributes.placedBuildings}
                ruins={islandInfo.attributes.ruins}
                yard={yard.filter((c) => !c.started)}
                onTileClick={(x, y) => {
                    const building = buildingOnTile(islandInfo, x, y);
                    setSelection(
                        building ? { kind: "building", x: building.x, y: building.y } : { kind: "tile", x, y },
                    );
                }}
            />
            <IslandLinks islandId={islandId} />
            {/*
                closes the building details or the build menu on a click outside them, as the original mcBackBut
                (Inter.attachBackBut, from pan/Building.hx and pan/ConstructBuilding.hx)
            */}
            {selection && <div className="back-button" onClick={closeSelection} />}
            <IslandInfoPanel
                islandInfo={islandInfo}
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
                                const index = yard.findIndex(
                                    (c) => c.x === selectedBuilding.x && c.y === selectedBuilding.y,
                                );
                                if (index >= 0) void order(() => remote.cancelProduction({ islandId, index }));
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
                onCancel={(index, group) => {
                    void order(() => remote.cancelProduction({ islandId, index, group }));
                }}
                onSwap={(index, dest) => {
                    void order(() => remote.swapProduction({ islandId, index, dest }));
                }}
            />
        </div>
    );
}
