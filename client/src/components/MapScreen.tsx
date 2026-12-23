import { Application } from "@pixi/react";
import { GlowFilter } from "pixi-filters";
import { TextStyle, type Graphics } from "pixi.js";
import { useCallback, useMemo, useState } from "react";
import {
    ISLAND_GRID_MAX,
    Tile,
    getGridCenterTile,
    getMinMaxGrid,
    tileAt,
    type FleetInfo,
    type GameInfo,
    type IslandInfo,
} from "@skywar/common";
import { asset, useTexture } from "../assets.ts";
import { useGame } from "../gameContext.ts";
import { FleetInfoPanel } from "./FleetInfoPanel.tsx";
import { PixiViewport } from "./PixiViewport.tsx";

const MARGIN = 60;
const SHIP_NCOLS = 6;
const SHIP_ICON_LEN = 22;
const STAGE_WIDTH = 800;
const STAGE_HEIGHT = 500;
const TILE_SIZE = 4;
const GOLD = 0xcc8601;

const textStyle = new TextStyle({ fill: 0xffffff, fontSize: 10 });
const fleetGlow = [new GlowFilter({ distance: 15, outerStrength: 2, color: GOLD })];

enum MapState {
    IDLE,
    FLEET_INFO,
    FLEET_INFO_TARGET_SELECTED,
}

/**
 * Project a grid point onto the map: rotate 45° around the island center,
 * then flatten vertically (isometric look).
 */
function projectGrid(px: number, py: number, center: { x: number; y: number }): [number, number] {
    const tx = px - center.x;
    const ty = py - center.y;
    const s = Math.SQRT1_2;
    const rx = (tx - ty) * s;
    const ry = (tx + ty) * s;
    return [rx * TILE_SIZE * 1.5, ry * (TILE_SIZE / 2) * 1.5];
}

/** @returns the player's own units on the island */
function ownFleet(island: IslandInfo | undefined, playerId: number): FleetInfo | undefined {
    return island?.attributes.fleets.find((fleet) => fleet.ownerId === playerId);
}

function islandPos(island: IslandInfo): [number, number] {
    return [island.attributes.x + MARGIN, island.attributes.y + MARGIN];
}

function ShipIcon({ type, x, y, glowing }: { type: string; x: number; y: number; glowing: boolean }) {
    const texture = useTexture(asset(`ship/icon/ic_${type}.png`));
    return <pixiSprite texture={texture} x={x} y={y} filters={glowing ? fleetGlow : []} />;
}

function Island({
    island,
    playerId,
    onClick,
    onHover,
    onFleetSelected,
    isFleetGlowing,
}: {
    island: IslandInfo;
    playerId: number;
    onClick: (island: IslandInfo) => void;
    onHover: (island: IslandInfo, hovered: boolean) => void;
    onFleetSelected: (island: IslandInfo) => void;
    isFleetGlowing: boolean;
}) {
    const [hovered, setHovered] = useState(false);
    const grid = island.attributes.grid;
    const center = useMemo(() => getGridCenterTile(grid), [grid]);
    const { max } = useMemo(() => getMinMaxGrid(grid), [grid]);

    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            for (let x = 0; x < ISLAND_GRID_MAX; x++) {
                for (let y = 0; y < ISLAND_GRID_MAX; y++) {
                    if (tileAt(grid, x, y) === Tile.EMPTY) continue;
                    g.poly([
                        ...projectGrid(x, y, center),
                        ...projectGrid(x + 1, y, center),
                        ...projectGrid(x + 1, y + 1, center),
                        ...projectGrid(x, y + 1, center),
                    ]);
                }
            }
            g.fill(hovered ? 0xaaaaaa : 0x000000);
        },
        [grid, center, hovered],
    );

    const [x, y] = islandPos(island);
    const units = ownFleet(island, playerId)?.units ?? [];
    const rows = Math.ceil(units.length / SHIP_NCOLS);
    const fleetWidth = Math.min(units.length, SHIP_NCOLS) * SHIP_ICON_LEN;
    const labelY = ((max.y + 1) * TILE_SIZE) / 2;

    return (
        <pixiContainer x={x} y={y}>
            <pixiGraphics
                draw={draw}
                eventMode="static"
                cursor="pointer"
                onPointerOver={() => {
                    setHovered(true);
                    onHover(island, true);
                }}
                onPointerOut={() => {
                    setHovered(false);
                    onHover(island, false);
                }}
                onPointerDown={() => {
                    onClick(island);
                }}
            />
            {units.length > 0 && (
                <pixiContainer
                    x={-fleetWidth / 2}
                    y={-rows * SHIP_ICON_LEN - SHIP_ICON_LEN}
                    eventMode="static"
                    cursor="pointer"
                    onPointerDown={() => {
                        onFleetSelected(island);
                    }}
                >
                    {units.map((unit, idx) => (
                        <ShipIcon
                            key={unit.id}
                            type={unit.type}
                            x={(idx % SHIP_NCOLS) * SHIP_ICON_LEN}
                            y={Math.floor(idx / SHIP_NCOLS) * SHIP_ICON_LEN}
                            glowing={isFleetGlowing}
                        />
                    ))}
                </pixiContainer>
            )}
            <pixiText text={island.attributes.name} y={labelY} style={textStyle} anchor={0.5} />
            {island.attributes.owner && (
                <pixiText text={island.attributes.owner.name} y={labelY + 14} style={textStyle} anchor={0.5} />
            )}
        </pixiContainer>
    );
}

function WorldBackground({ width, height }: { width: number; height: number }) {
    const texture = useTexture(asset("background/map.png"));
    const draw = useCallback(
        (g: Graphics) => {
            const maxRays = 40;
            const maxCircle = 10;
            const dist = Math.hypot(width, height) / 2;
            const cx = width / 2;
            const cy = height / 2;
            g.clear();
            for (let i = 0; i < maxRays; i++) {
                const a = ((Math.PI * 2) / maxRays) * i;
                g.moveTo(cx + 50 * Math.cos(a), cy + 50 * Math.sin(a));
                g.lineTo(cx + dist * Math.cos(a), cy + dist * Math.sin(a));
            }
            for (let i = 0; i < maxCircle; i++) {
                g.circle(cx, cy, dist * Math.pow(i / maxCircle, 2));
            }
            g.stroke({ width: 1, color: GOLD });
        },
        [width, height],
    );

    return (
        <>
            <pixiSprite texture={texture} width={width} height={height} />
            <pixiGraphics draw={draw} alpha={0.1} />
        </>
    );
}

function WorldRenderer({
    gameInfo,
    onFleetSelected,
    onIslandSelected,
    onIslandHovered,
    selectedFleetIslandId,
    targetIslandId,
}: {
    gameInfo: GameInfo;
    onIslandHovered: (island: IslandInfo, hovered: boolean) => void;
    onFleetSelected: (island: IslandInfo) => void;
    onIslandSelected: (island: IslandInfo) => void;
    selectedFleetIslandId: number | null;
    targetIslandId: number | null;
}) {
    const islands = gameInfo.attributes.islands;
    const worldWidth = gameInfo.attributes.mapWidth + 2 * MARGIN;
    const worldHeight = gameInfo.attributes.mapHeight + 2 * MARGIN;

    const origin = islands.find((i) => Number(i.id) === selectedFleetIslandId);
    const target = islands.find((i) => Number(i.id) === targetIslandId);

    const drawLine = useCallback(
        (g: Graphics) => {
            g.clear();
            if (origin && target) {
                g.moveTo(...islandPos(origin));
                g.lineTo(...islandPos(target));
                g.stroke({ width: 1, color: GOLD });
            }
        },
        [origin, target],
    );

    return (
        <Application width={STAGE_WIDTH} height={STAGE_HEIGHT}>
            <PixiViewport width={STAGE_WIDTH} height={STAGE_HEIGHT} worldWidth={worldWidth} worldHeight={worldHeight}>
                <WorldBackground width={worldWidth} height={worldHeight} />
                {islands.map((island) => (
                    <Island
                        key={island.id}
                        island={island}
                        playerId={gameInfo.attributes.playerId}
                        onClick={onIslandSelected}
                        onFleetSelected={onFleetSelected}
                        isFleetGlowing={selectedFleetIslandId === Number(island.id)}
                        onHover={onIslandHovered}
                    />
                ))}
                <pixiGraphics draw={drawLine} />
            </PixiViewport>
        </Application>
    );
}

export function MapScreen() {
    const { gameInfo, setIslandId, setCurrentScreen } = useGame();
    const [selectedFleetIslandId, setSelectedFleetIslandId] = useState<number | null>(null);
    const [targetIsland, setTargetIsland] = useState<number | null>(null);
    const [state, setState] = useState<MapState>(MapState.IDLE);

    // Read the fleet from the latest game info so the panel stays up to date
    const selectedFleet: FleetInfo | null =
        ownFleet(
            gameInfo.attributes.islands.find((i) => Number(i.id) === selectedFleetIslandId),
            gameInfo.attributes.playerId,
        ) ?? null;

    return (
        <div className="screen" id="map-screen">
            <WorldRenderer
                gameInfo={gameInfo}
                onIslandSelected={(island) => {
                    const id = Number(island.id);
                    if (state === MapState.IDLE) {
                        setIslandId(id);
                        setCurrentScreen("isle");
                    } else if (state === MapState.FLEET_INFO) {
                        setTargetIsland(id);
                        setState(MapState.FLEET_INFO_TARGET_SELECTED);
                    } else if (targetIsland === id) {
                        setTargetIsland(null);
                        setState(MapState.FLEET_INFO);
                    } else {
                        setTargetIsland(id);
                    }
                }}
                onFleetSelected={(island) => {
                    if (state === MapState.IDLE) {
                        setSelectedFleetIslandId(Number(island.id));
                        setState(MapState.FLEET_INFO);
                    } else {
                        setSelectedFleetIslandId(null);
                        setTargetIsland(null);
                        setState(MapState.IDLE);
                    }
                }}
                onIslandHovered={(island, hovered) => {
                    if (state === MapState.FLEET_INFO) {
                        setTargetIsland(hovered ? Number(island.id) : null);
                    }
                }}
                targetIslandId={targetIsland}
                selectedFleetIslandId={selectedFleetIslandId}
            />
            {selectedFleet && <FleetInfoPanel key={selectedFleetIslandId} fleet={selectedFleet} />}
        </div>
    );
}
