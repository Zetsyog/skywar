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
import { TILE_H, TILE_W, pixelToTileCoord, tileToPixelCoord } from "./iso.ts";

const STAGE_WIDTH = 800;
const STAGE_HEIGHT = 500;
/** Offset of the island grid inside the stage */
const ORIGIN = { x: 250, y: -150 };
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
/** ether.png is a whole tile with its plume above: 16 px taller than a dirt tile */
const GEYSER_DY = -16;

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

function Building({ x, y, type, progress }: { x: number; y: number; type: BuildingType; progress: number }) {
    const big = buildingSize(type) === 2;
    let spriteName: string = type;
    if (progress < 1) {
        spriteName = (progress === 0 ? "planned_" : "progress_") + (big ? "2x2" : "1x1");
    }
    const barWidth = 25;
    const barX = (big ? TILE_W : TILE_W / 2) - barWidth / 2;
    return (
        <>
            <TextureSprite url={asset(`island/buildings/${spriteName}.png`)} x={x} y={y - 70} />
            {progress > 0 && progress < 1 && (
                <>
                    <Bar x={x + barX} y={y} width={barWidth} color={0x555555} alpha={0.8} />
                    <Bar x={x + barX} y={y} width={barWidth * progress} color={0x00ff00} alpha={1} />
                </>
            )}
        </>
    );
}

/**
 * Sprite drawn on a void tile next to land, chosen from its land neighbours.
 */
function borderSprite(grid: Tile[][], x: number, y: number): { name: string; dx: number; dy: number } | null {
    const top = tileAt(grid, x, y - 1) !== Tile.EMPTY;
    const bottom = tileAt(grid, x, y + 1) !== Tile.EMPTY;
    const left = tileAt(grid, x - 1, y) !== Tile.EMPTY;
    const right = tileAt(grid, x + 1, y) !== Tile.EMPTY;
    const key = `${+top}${+bottom}${+left}${+right}`;
    // top bottom left right -> sprite, offset
    const table: Record<string, [string, number, number]> = {
        "1000": ["1005", 20, 2], // simple bottom border
        "0010": ["994", 0, 0], // simple right border
        "0100": ["1021", 0, 11], // simple top border
        "0001": ["1010", 22, 18], // simple left border
        "1010": ["1008", 0, 0],
        "1110": ["1027", 0, 0],
        "1111": ["1035", 0, 0], // enclave
        "1100": ["1025", 0, 0],
        "0101": ["1029", 0, 11],
        "0110": ["1023", 0, 0],
        "1001": ["1017", 21, 0],
        "1101": ["1033", 0, 0],
        "1011": ["1019", 0, 0],
        "0111": ["1031", 0, 0],
        "0011": ["1015", 0, 0],
    };
    const entry = table[key];
    return entry ? { name: entry[0], dx: entry[1], dy: entry[2] } : null;
}

/**
 * Static layer: land tiles, ether geysers and borders. Only recomputed when the grid changes.
 */
function TerrainLayer({ grid }: { grid: Tile[][] }) {
    const elements = useMemo(() => {
        const out: React.ReactElement[] = [];
        for (let x = 0; x < ISLAND_GRID_MAX; x++) {
            for (let y = 0; y < ISLAND_GRID_MAX; y++) {
                const p = tileToPixelCoord(x, y);
                const tile = tileAt(grid, x, y);
                if (tile === Tile.ETHER) {
                    out.push(
                        <TextureSprite
                            key={`t${x}x${y}`}
                            url={asset("island/buildings/ether.png")}
                            x={p.x}
                            y={p.y + GEYSER_DY}
                        />,
                    );
                } else if (tile !== Tile.EMPTY) {
                    out.push(
                        <TextureSprite key={`t${x}x${y}`} url={asset("island/buildings/dirt_0.png")} x={p.x} y={p.y} />,
                    );
                } else {
                    const border = borderSprite(grid, x, y);
                    if (border) {
                        out.push(
                            <TextureSprite
                                key={`b${x}x${y}`}
                                url={asset(`island/${border.name}.png`)}
                                x={p.x + border.dx}
                                y={p.y + border.dy}
                            />,
                        );
                    }
                }
            }
        }
        return out;
    }, [grid]);
    return <>{elements}</>;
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

function RuinLayer({ ruins }: { ruins: Ruin[] }) {
    return (
        <>
            {ruins.map((ruin) => {
                const p = tileToPixelCoord(ruin.x, ruin.y);
                return (
                    <TextureSprite
                        key={`r${ruin.x}x${ruin.y}`}
                        url={asset(`island/buildings/${ruin.type}.png`)}
                        x={p.x}
                        y={p.y - 70}
                        tint={RUIN_TINT}
                        alpha={RUIN_ALPHA}
                    />
                );
            })}
        </>
    );
}

function IslandRenderer({
    grid,
    placedBuildings,
    ruins,
    yard,
    onTileClick,
}: {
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

    // Buildings and planned constructions, drawn back to front
    const buildings = useMemo(() => {
        const items = [
            ...placedBuildings.map((b) => ({ key: `b${b.id}`, x: b.x, y: b.y, type: b.type, progress: b.progress })),
            ...yard.flatMap((c, i) =>
                c.x !== undefined && c.y !== undefined && isBuildingType(c.type)
                    ? [{ key: `q${i}`, x: c.x, y: c.y, type: c.type, progress: 0 }]
                    : [],
            ),
        ];
        return items.sort((a, b) => (a.y === b.y ? a.x - b.x : a.y - b.y));
    }, [placedBuildings, yard]);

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
                <TerrainLayer grid={grid} />
                <RuinLayer ruins={ruins} />
                {buildings.map((b) => {
                    const p = tileToPixelCoord(b.x, b.y);
                    return <Building key={b.key} x={p.x} y={p.y} type={b.type} progress={b.progress} />;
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
            {/* closes the building details on a click outside them, as the original mcBackBut (Inter.attachBackBut) */}
            {selectedBuilding && <div className="back-button" onClick={closeSelection} />}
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
