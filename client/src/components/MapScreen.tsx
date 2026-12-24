import { Application } from "@pixi/react";
import { GlowFilter } from "pixi-filters";
import { TextStyle, type Graphics, type TextStyleOptions } from "pixi.js";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
    arrivalSpeed,
    BuildingType,
    fleetRange,
    fleetSpeed,
    getGridCenterTile,
    getMinMaxGrid,
    ISLAND_GRID_MAX,
    mapDistance,
    Tile,
    tileAt,
    travelDuration,
    type FleetInfo,
    type GameInfo,
    type IslandInfo,
    type TravelInfo,
    type TravelOptions,
    type UnitInfo,
} from "@skywar/common";
import { asset, useTexture } from "../assets.ts";
import { playerColor } from "../colors.ts";
import { cycleFleet, playerFleets, travelProgress, type FleetSelection } from "../fleets.ts";
import { useGame } from "../gameContext.ts";
import { firstOwnIslandId } from "../links.ts";
import { ApiError, remote } from "../remote.ts";
import type { Settings } from "../settings.ts";
import { formatDuration } from "../time.ts";
import { FleetInfoPanel, type FleetPanelMode } from "./FleetInfoPanel.tsx";
import { PixiViewport } from "./PixiViewport.tsx";

const MARGIN = 60;
const SHIP_NCOLS = 6;
const SHIP_ICON_LEN = 22;
const STAGE_WIDTH = 800;
const STAGE_HEIGHT = 500;
const TILE_SIZE = 4;
const GOLD = 0xcc8601;
const RED = 0xcc2200;
/** How often fleets in flight move on the map */
const TRAVEL_FRAME_MS = 250;

/** Island names (Cs.hx COLOR_TEXT), bold as in Map.hx */
const NAME_STYLE: Partial<TextStyleOptions> = {
    fill: 0xff9900,
    fontSize: 10,
    fontWeight: "bold",
    fontFamily: ["Verdana", "DejaVu Sans", "sans-serif"],
};
const nameStyle = new TextStyle(NAME_STYLE);
/** The top of a free island's tiles (Cs.hx COLOR_SKY, as the tinted tile shows it) */
const FREE_ISLAND_COLOR = 0xc68a1c;
/** How much darker the side of an island's tiles is than their top */
const SIDE_SHADE = 0.55;
/** Depth of the side of an island's tiles, in pixels */
const SIDE_DEPTH = 2;

/** @returns the colour, darker by a factor below 1 (0: black), lighter above */
function shade(color: number, factor: number): number {
    const channel = (shift: number) => Math.min(0xff, Math.round(((color >> shift) & 0xff) * factor)) << shift;
    return channel(16) | channel(8) | channel(0);
}
const timeStyle = new TextStyle({ fill: 0xffd27a, fontSize: 12, fontWeight: "bold" });
const fleetGlow = [new GlowFilter({ distance: 15, outerStrength: 2, color: GOLD })];

const DEFAULT_OPTIONS: TravelOptions = { oneShot: true, autoColonize: false, priorities: [] };

/** What the fleet panel shows */
type Selection = FleetSelection;

/** The player picks where to send these units */
interface SendMode {
    fromId: number;
    unitIds: number[];
    range: number;
    speed: number;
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
function ownFleet(island: IslandInfo | undefined, playerId: number | null): FleetInfo | undefined {
    return island?.attributes.fleets.find((fleet) => fleet.ownerId === playerId);
}

function islandPos(island: IslandInfo): [number, number] {
    return [island.attributes.x + MARGIN, island.attributes.y + MARGIN];
}

/** @returns where the map opens: on the player's first island */
function homeCenter(gameInfo: GameInfo): { x: number; y: number } | undefined {
    const id = firstOwnIslandId(gameInfo);
    const home = id === undefined ? undefined : findIsland(gameInfo, id);
    if (!home) return undefined;
    const [x, y] = islandPos(home);
    return { x, y };
}

function findIsland(gameInfo: GameInfo, id: number): IslandInfo | undefined {
    return gameInfo.attributes.islands.find((i) => Number(i.id) === id);
}

/**
 * @returns the travel time shown when hovering an island, in ticks: faster towards the
 * player's own island with a Watch tower (the server decides the real one)
 */
function previewTicks(gameInfo: GameInfo, send: SendMode, from: IslandInfo, to: IslandInfo): number {
    const { playerId, travelTicksPerUnit } = gameInfo.attributes;
    const toOwnWatchTower =
        to.attributes.owner?.id === playerId &&
        to.attributes.placedBuildings.some((b) => b.type === BuildingType.WATCH_TOWER && b.progress >= 1);
    const speed = arrivalSpeed(send.speed, toOwnWatchTower);
    return travelDuration(mapDistance(from.attributes, to.attributes), speed, travelTicksPerUnit);
}

/** @returns the colour of a life bar: green, then yellow, orange and red as the unit loses life */
function lifeColor(ratio: number): number {
    if (ratio < 0.25) return 0xff0000;
    if (ratio < 0.5) return 0xff8800;
    if (ratio < 0.75) return 0xffff00;
    return 0x00ff00;
}

/** A thin bar under a ship icon (`PAR_DISPLAY_UNIT_LIFE`, archive/client/jeu/src/inter/Map.hx) */
function LifeBar({ unit, x, y }: { unit: UnitInfo; x: number; y: number }) {
    const ratio = unit.maxLife > 0 ? Math.min(1, unit.life / unit.maxLife) : 0;
    const draw = useCallback(
        (g: Graphics) => {
            const width = SHIP_ICON_LEN - 4;
            g.clear();
            g.rect(0, 0, width, 2).fill({ color: 0x000000, alpha: 0.7 });
            g.rect(0, 0, width * ratio, 2).fill(lifeColor(ratio));
        },
        [ratio],
    );
    return <pixiGraphics draw={draw} x={x + 2} y={y + SHIP_ICON_LEN - 3} />;
}

function ShipIcon({ type, x, y, glowing }: { type: string; x: number; y: number; glowing: boolean }) {
    const texture = useTexture(asset(`ship/icon/ic_${type}.png`));
    return <pixiSprite texture={texture} x={x} y={y} filters={glowing ? fleetGlow : []} />;
}

/** Ship icons in rows of SHIP_NCOLS, centred above (x, y) */
function ShipGroup({
    units,
    x,
    y,
    glowing,
    showLife,
    onClick,
}: {
    units: UnitInfo[];
    x: number;
    y: number;
    glowing: boolean;
    showLife: boolean;
    onClick: () => void;
}) {
    const rows = Math.ceil(units.length / SHIP_NCOLS);
    const width = Math.min(units.length, SHIP_NCOLS) * SHIP_ICON_LEN;
    return (
        <pixiContainer
            x={x - width / 2}
            y={y - rows * SHIP_ICON_LEN}
            eventMode="static"
            cursor="pointer"
            onPointerDown={onClick}
        >
            {units.map((unit, idx) => {
                const ux = (idx % SHIP_NCOLS) * SHIP_ICON_LEN;
                const uy = Math.floor(idx / SHIP_NCOLS) * SHIP_ICON_LEN;
                return (
                    <pixiContainer key={unit.id}>
                        <ShipIcon type={unit.type} x={ux} y={uy} glowing={glowing} />
                        {showLife && <LifeBar unit={unit} x={ux} y={uy} />}
                    </pixiContainer>
                );
            })}
        </pixiContainer>
    );
}

function Island({
    island,
    playerId,
    onClick,
    onHover,
    onFleetSelected,
    isFleetGlowing,
    settings,
}: {
    island: IslandInfo;
    playerId: number | null;
    settings: Settings;
    onClick: (island: IslandInfo) => void;
    onHover: (island: IslandInfo, hovered: boolean) => void;
    onFleetSelected: (island: IslandInfo) => void;
    isFleetGlowing: boolean;
}) {
    const [hovered, setHovered] = useState(false);
    const grid = island.attributes.grid;
    const center = useMemo(() => getGridCenterTile(grid), [grid]);
    const { max } = useMemo(() => getMinMaxGrid(grid), [grid]);

    const ownerId = island.attributes.owner?.id;
    const draw = useCallback(
        (g: Graphics) => {
            // The miniature of the island: its tiles in the owner's colour, with their side under them and a
            // dot on each geyser (archive/client/jeu/src/inter/Map.hx drawPlanet, getMiniature)
            const top = ownerId === undefined ? FREE_ISLAND_COLOR : playerColor(ownerId);
            const tiles: [number, number][] = [];
            for (let x = 0; x < ISLAND_GRID_MAX; x++) {
                for (let y = 0; y < ISLAND_GRID_MAX; y++) {
                    if (tileAt(grid, x, y) !== Tile.EMPTY) tiles.push([x, y]);
                }
            }
            const tile = (x: number, y: number, dy: number) => {
                const corners = [
                    projectGrid(x, y, center),
                    projectGrid(x + 1, y, center),
                    projectGrid(x + 1, y + 1, center),
                    projectGrid(x, y + 1, center),
                ];
                g.poly(corners.flatMap(([px, py]) => [px, py + dy]));
            };
            g.clear();
            for (const [x, y] of tiles) tile(x, y, SIDE_DEPTH);
            g.fill(shade(top, SIDE_SHADE));
            for (const [x, y] of tiles) tile(x, y, 0);
            g.fill(hovered ? shade(top, 1.25) : top);
            for (const [x, y] of tiles) {
                if (tileAt(grid, x, y) !== Tile.ETHER) continue;
                const [cx, cy] = projectGrid(x + 0.5, y + 0.5, center);
                g.rect(cx - 1.5, cy - 1, 3, 2);
            }
            g.fill(0xffffff);
        },
        [grid, center, hovered, ownerId],
    );

    const [x, y] = islandPos(island);
    const units = ownFleet(island, playerId)?.units ?? [];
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
                <ShipGroup
                    units={units}
                    x={0}
                    y={-SHIP_ICON_LEN}
                    glowing={isFleetGlowing}
                    showLife={settings.unitLifeOnMap}
                    onClick={() => {
                        onFleetSelected(island);
                    }}
                />
            )}
            {settings.islandInfoOnMap && (
                <pixiText text={island.attributes.name} y={labelY} style={nameStyle} anchor={0.5} />
            )}
            {settings.islandInfoOnMap && island.attributes.owner && (
                <OwnerName name={island.attributes.owner.name} playerId={island.attributes.owner.id} y={labelY + 13} />
            )}
        </pixiContainer>
    );
}

/** The owner of an island, in their colour, under its name (Map.hx drawPlanet `playerField`) */
function OwnerName({ name, playerId, y }: { name: string; playerId: number; y: number }) {
    const style = useMemo(() => new TextStyle({ ...NAME_STYLE, fill: playerColor(playerId) }), [playerId]);
    return <pixiText text={`(${name})`} y={y} style={style} anchor={0.5} />;
}

/** A fleet in flight: its route, and its ships where they are now */
function Travel({
    gameInfo,
    travel,
    nowMs,
    selected,
    showLife,
    onSelected,
}: {
    gameInfo: GameInfo;
    travel: TravelInfo;
    nowMs: number;
    selected: boolean;
    showLife: boolean;
    onSelected: (travel: TravelInfo) => void;
}) {
    const start = findIsland(gameInfo, travel.startId);
    const dest = findIsland(gameInfo, travel.destId);
    const progress = travelProgress(gameInfo, travel, nowMs);
    const [sx, sy] = start ? islandPos(start) : [0, 0];
    const [ex, ey] = dest ? islandPos(dest) : [0, 0];
    const x = sx + (ex - sx) * progress;
    const y = sy + (ey - sy) * progress;

    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            g.moveTo(x, y);
            g.lineTo(ex, ey);
            g.stroke({ width: 1, color: GOLD, alpha: 0.8 });
        },
        [x, y, ex, ey],
    );

    if (!start || !dest) return null;
    return (
        <>
            <pixiGraphics draw={draw} />
            <ShipGroup
                units={travel.units}
                x={x}
                y={y}
                glowing={selected}
                showLife={showLife}
                onClick={() => {
                    onSelected(travel);
                }}
            />
        </>
    );
}

/** The range of the fleet being sent, and the route and time to the hovered island */
function SendOverlay({ gameInfo, send, hoveredId }: { gameInfo: GameInfo; send: SendMode; hoveredId: number | null }) {
    const from = findIsland(gameInfo, send.fromId);
    const to = hoveredId === null || hoveredId === send.fromId ? undefined : findIsland(gameInfo, hoveredId);
    const inRange = from && to ? mapDistance(from.attributes, to.attributes) <= send.range : false;

    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            if (!from) return;
            const [fx, fy] = islandPos(from);
            g.circle(fx, fy, send.range);
            g.fill({ color: GOLD, alpha: 0.08 });
            g.stroke({ width: 1, color: GOLD, alpha: 0.6 });
            if (to) {
                g.moveTo(fx, fy);
                g.lineTo(...islandPos(to));
                g.stroke({ width: 2, color: inRange ? GOLD : RED });
            }
        },
        [from, to, send.range, inRange],
    );

    let label = "";
    if (from && to) {
        label = inRange
            ? formatDuration(previewTicks(gameInfo, send, from, to) * gameInfo.attributes.tickDuration * 1000)
            : "Out of range";
    }
    const [lx, ly] = to ? islandPos(to) : [0, 0];
    return (
        <>
            <pixiGraphics draw={draw} />
            {label && <pixiText text={label} x={lx} y={ly - 12} style={timeStyle} anchor={0.5} />}
        </>
    );
}

function WorldBackground({ width, height }: { width: number; height: number }) {
    const texture = useTexture(asset("background/map.png"));
    const draw = useCallback(
        (g: Graphics) => {
            // archive/client/jeu/src/inter/Map.hx initBg: 80 rays from 100 px off the centre, then the circles
            const maxRays = 80;
            const maxCircle = 10;
            const dist = Math.hypot(width, height) / 2;
            const cx = width / 2;
            const cy = height / 2;
            g.clear();
            for (let i = 0; i < maxRays; i++) {
                const a = ((Math.PI * 2) / maxRays) * i;
                g.moveTo(cx + 100 * Math.cos(a), cy + 100 * Math.sin(a));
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
            <pixiGraphics draw={draw} alpha={0.3} />
        </>
    );
}

function WorldRenderer({
    gameInfo,
    selection,
    send,
    hoveredId,
    nowMs,
    settings,
    onFleetSelected,
    onTravelSelected,
    onIslandSelected,
    onIslandHovered,
}: {
    gameInfo: GameInfo;
    /** Passed down: the Pixi tree does not see the React context */
    settings: Settings;
    selection: Selection | null;
    send: SendMode | null;
    hoveredId: number | null;
    nowMs: number;
    onIslandHovered: (island: IslandInfo, hovered: boolean) => void;
    onFleetSelected: (island: IslandInfo) => void;
    onTravelSelected: (travel: TravelInfo) => void;
    onIslandSelected: (island: IslandInfo) => void;
}) {
    const { islands, travels, playerId } = gameInfo.attributes;
    const worldWidth = gameInfo.attributes.mapWidth + 2 * MARGIN;
    const worldHeight = gameInfo.attributes.mapHeight + 2 * MARGIN;

    return (
        <Application width={STAGE_WIDTH} height={STAGE_HEIGHT}>
            <PixiViewport
                width={STAGE_WIDTH}
                height={STAGE_HEIGHT}
                worldWidth={worldWidth}
                worldHeight={worldHeight}
                initialCenter={homeCenter(gameInfo)}
            >
                <WorldBackground width={worldWidth} height={worldHeight} />
                {send && <SendOverlay gameInfo={gameInfo} send={send} hoveredId={hoveredId} />}
                {islands.map((island) => (
                    <Island
                        key={island.id}
                        island={island}
                        playerId={playerId}
                        onClick={onIslandSelected}
                        onFleetSelected={onFleetSelected}
                        isFleetGlowing={selection?.kind === "island" && selection.islandId === Number(island.id)}
                        settings={settings}
                        onHover={onIslandHovered}
                    />
                ))}
                {travels.map((travel) => (
                    <Travel
                        key={travel.id}
                        gameInfo={gameInfo}
                        travel={travel}
                        nowMs={nowMs}
                        selected={selection?.kind === "travel" && selection.travelId === travel.id}
                        showLife={settings.unitLifeOnMap}
                        onSelected={onTravelSelected}
                    />
                ))}
            </PixiViewport>
        </Application>
    );
}

/** The wall clock, updated every TRAVEL_FRAME_MS while `running` */
function useNow(running: boolean): number {
    const [nowMs, setNowMs] = useState(() => Date.now());
    useEffect(() => {
        if (!running) return;
        const timer = setInterval(() => {
            setNowMs(Date.now());
        }, TRAVEL_FRAME_MS);
        return () => {
            clearInterval(timer);
        };
    }, [running]);
    return nowMs;
}

export function MapScreen() {
    const { gameInfo, setIslandId, setCurrentScreen, refreshGame, notify, settings } = useGame();
    const { playerId, travels } = gameInfo.attributes;
    const { technologies } = gameInfo.attributes.playerResources;
    const [selection, setSelection] = useState<Selection | null>(null);
    const [send, setSend] = useState<SendMode | null>(null);
    const [hoveredId, setHoveredId] = useState<number | null>(null);
    const [options, setOptions] = useState<TravelOptions>(DEFAULT_OPTIONS);
    const nowMs = useNow(travels.length > 0);

    async function order(request: () => Promise<void>) {
        try {
            await request();
        } catch (err) {
            notify(err instanceof ApiError ? err.message : "Cannot reach the server");
        }
        refreshGame();
    }

    function closePanel() {
        setSelection(null);
        setSend(null);
        setOptions(DEFAULT_OPTIONS);
    }

    function pickDestination(island: IslandInfo) {
        if (!send) return;
        const destId = Number(island.id);
        if (destId === send.fromId) {
            setSend(null);
            return;
        }
        // Lang.hx ARE_YOU_SURE_BACK_UNAVAILABLE
        const from = findIsland(gameInfo, send.fromId);
        if (
            from?.attributes.owner?.id !== playerId &&
            !window.confirm("This fleet will not be able to come back: you do not own the island it leaves from.")
        ) {
            return;
        }
        const request = { islandId: send.fromId, units: send.unitIds, destId, options };
        closePanel();
        void order(() => remote.startTravel(request));
    }

    function cycle(step: number) {
        const next = cycleFleet(playerFleets(gameInfo, Date.now()), selection, step);
        setSend(null);
        setOptions(DEFAULT_OPTIONS);
        setSelection(next);
    }

    // Read the fleet from the latest game info so the panel stays up to date
    const selectedIsland = selection?.kind === "island" ? findIsland(gameInfo, selection.islandId) : undefined;
    const stationed = ownFleet(selectedIsland, playerId);
    const travel = selection?.kind === "travel" ? travels.find((t) => t.id === selection.travelId) : undefined;

    let panel = null;
    if (selectedIsland && stationed && !send) {
        const fromId = Number(selectedIsland.id);
        const mode: FleetPanelMode = {
            kind: "stationed",
            islandIsFree: selectedIsland.attributes.owner === null,
            onSend: (unitIds) => {
                const units = stationed.units.filter((u) => unitIds.includes(u.id));
                setSend({
                    fromId,
                    unitIds,
                    range: fleetRange(units, technologies),
                    speed: fleetSpeed(units, technologies),
                });
            },
            onDrop: (unitIds) => {
                void order(() => remote.dropColonists({ islandId: fromId, units: unitIds }));
            },
            onScrap: (unitIds) => {
                void order(() => remote.destroyUnits({ units: unitIds }));
            },
        };
        panel = (
            <FleetInfoPanel
                key={`island-${selectedIsland.id}`}
                units={stationed.units}
                technologies={technologies}
                targetPercents={gameInfo.attributes.playerResources.targetPercents}
                options={options}
                onOptionsChange={setOptions}
                mode={mode}
                onCycle={cycle}
            />
        );
    } else if (travel) {
        const origin = findIsland(gameInfo, travel.originId);
        const mode: FleetPanelMode = {
            kind: "travel",
            canCancel: !travel.isReturning && origin?.attributes.owner?.id === playerId,
            onCancel: () => {
                void order(() => remote.cancelTravel(travel.id));
            },
        };
        panel = (
            <FleetInfoPanel
                key={`travel-${travel.id.toString()}`}
                units={travel.units}
                technologies={technologies}
                targetPercents={gameInfo.attributes.playerResources.targetPercents}
                options={travel.options}
                onOptionsChange={(changed) => {
                    void order(() => remote.modifyTravel(travel.id, changed));
                }}
                mode={mode}
                onCycle={cycle}
            />
        );
    }

    return (
        <div className="screen" id="map-screen">
            <WorldRenderer
                gameInfo={gameInfo}
                selection={selection}
                send={send}
                hoveredId={hoveredId}
                nowMs={nowMs}
                settings={settings}
                onIslandSelected={(island) => {
                    if (send) {
                        pickDestination(island);
                    } else if (selection) {
                        closePanel();
                    } else {
                        setIslandId(Number(island.id));
                        setCurrentScreen("isle");
                    }
                }}
                onFleetSelected={(island) => {
                    if (send) {
                        pickDestination(island);
                        return;
                    }
                    const id = Number(island.id);
                    if (selection?.kind === "island" && selection.islandId === id) {
                        closePanel();
                    } else {
                        setOptions(DEFAULT_OPTIONS);
                        setSelection({ kind: "island", islandId: id });
                    }
                }}
                onTravelSelected={(selected) => {
                    if (send) return;
                    setSelection({ kind: "travel", travelId: selected.id });
                }}
                onIslandHovered={(island, hovered) => {
                    setHoveredId(hovered ? Number(island.id) : null);
                }}
            />
            {send && (
                <div id="send-hint">
                    Pick an island within range, or click the fleet&apos;s island to cancel
                    <button
                        onClick={() => {
                            setSend(null);
                        }}
                    >
                        Cancel
                    </button>
                </div>
            )}
            {panel}
        </div>
    );
}
