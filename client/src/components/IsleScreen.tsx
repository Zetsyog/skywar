import { Application } from "@pixi/react";
import { Rectangle, type FederatedPointerEvent, type Graphics } from "pixi.js";
import { useCallback, useMemo, useState } from "react";
import {
    buildingSize,
    isBuildingType,
    ISLAND_GRID_MAX,
    Tile,
    tileAt,
    type BuildingType,
    type DataConstruct,
    type IslandInfo,
    type PlacedBuilding,
} from "@skywar/common";
import { asset, useTexture } from "../assets.ts";
import { tickInterval, useGame } from "../gameContext.ts";
import { usePolling } from "../hooks/usePolling.ts";
import { ApiError, remote } from "../remote.ts";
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

function TextureSprite({ url, x, y }: { url: string; x: number; y: number }) {
    const texture = useTexture(url);
    return <pixiSprite texture={texture} x={x} y={y} />;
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
 * Static layer: land tiles and borders. Only recomputed when the grid changes.
 */
function TerrainLayer({ grid }: { grid: Tile[][] }) {
    const elements = useMemo(() => {
        const out: React.ReactElement[] = [];
        for (let x = 0; x < ISLAND_GRID_MAX; x++) {
            for (let y = 0; y < ISLAND_GRID_MAX; y++) {
                const p = tileToPixelCoord(x, y);
                if (tileAt(grid, x, y) !== Tile.EMPTY) {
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

function IslandRenderer({
    grid,
    placedBuildings,
    yard,
    onTileClick,
}: {
    grid: Tile[][];
    placedBuildings: PlacedBuilding[];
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

export function IsleScreen({ islandId }: { islandId: number }) {
    const { gameInfo, refreshGame, notify } = useGame();
    const [islandInfo, setIslandInfo] = useState<IslandInfo | null>(null);
    const [showBuildingSelector, setShowBuildingSelector] = useState(false);
    const [selectedTile, setSelectedTile] = useState<Tilepos>({ x: 0, y: 0 });

    const refreshIsland = usePolling(
        async (signal) => {
            setIslandInfo(await remote.getIslandInfo(islandId, signal));
        },
        tickInterval(gameInfo),
        [islandId],
    );

    async function order(build: () => Promise<void>) {
        try {
            await build();
        } catch (err) {
            notify(err instanceof ApiError ? err.message : "Cannot reach the server");
        }
        refreshIsland();
        refreshGame();
    }

    if (!islandInfo) {
        return <div className="screen" id="isle-screen" />;
    }

    return (
        <div className="screen" id="isle-screen">
            <IslandRenderer
                grid={islandInfo.attributes.grid}
                placedBuildings={islandInfo.attributes.placedBuildings}
                yard={islandInfo.attributes.yard.filter((c) => c.counter.start === -1)}
                onTileClick={(x, y) => {
                    setSelectedTile({ x, y });
                    setShowBuildingSelector(true);
                }}
            />
            <IslandInfoPanel
                islandInfo={islandInfo}
                showBuildingSelector={showBuildingSelector}
                onBuildingSelected={(type) => {
                    setShowBuildingSelector(false);
                    if (!type) return;
                    void order(() =>
                        remote.sendBuild({ kind: "building", islandId, type, x: selectedTile.x, y: selectedTile.y }),
                    );
                }}
                onShipSelected={(type) => {
                    void order(() => remote.sendBuild({ kind: "ship", islandId, type }));
                }}
            />
        </div>
    );
}
