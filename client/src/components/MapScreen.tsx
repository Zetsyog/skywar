import { Application, useTick } from "@pixi/react";
import { GlowFilter } from "pixi-filters";
import {
    BlurFilter,
    Rectangle,
    TextStyle,
    type Container,
    type Filter,
    type Graphics,
    type TextStyleOptions,
} from "pixi.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@skywar/common";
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
import { UI_FONT } from "../fonts.ts";
import { useStageSize } from "../frameFit.ts";
import { useGame } from "../gameContext.ts";
import { firstOwnIslandId } from "../links.ts";
import { gamePhase, isFreeIsland } from "../phase.ts";
import { remote } from "../remote.ts";
import type { Settings } from "../settings.ts";
import { formatShortDuration, ticksToMs } from "../time.ts";
import { FleetInfoPanel, type FleetPanelMode } from "./FleetInfoPanel.tsx";
import { useConfirm } from "./MessageBox.tsx";
import { PixiViewport, StageResize } from "./PixiViewport.tsx";

const MARGIN = 60;
const TILE_SIZE = 4;
const GOLD = 0xcc8601;
/** The pale gold of the map's lines (Cs.hx COLOR_LINE) */
const LINE_GOLD = 0xe0c86b;
/** The outline of the ships on the map (Cs.hx COLOR_SKY) */
const SHIP_OUTLINE = 0x875800;
const MOVE_YELLOW = 0xffff00;
/** The white glow of a free island under the mouse while the player picks a start island (Map.hx rollOverSettler) */
const SETTLER_GLOW = [new GlowFilter({ distance: 6, outerStrength: 3, color: 0xffffff, quality: 0.3 })];
/** How often fleets in flight move on the map and their time left changes */
const TRAVEL_FRAME_MS = 250;

/** Ships of a group are this far apart (Map.hx updateShipGroup) */
const SHIP_SPACING = 18;
/** A group has at most this many ships in a row */
const SHIP_MAX_COLS = 5;
/** A group's rows fit in this height */
const SHIP_GROUP_HEIGHT = 60;
/** How far above its island a docked group is centred */
const DOCKED_FLEET_Y = 30;
/** Space between the groups of different owners on one island */
const GROUP_GAP = 6;
/** How far docked ships bob up and down, in pixels (Map.hx updateShips) */
const BOB_AMPLITUDE = 2;
/** The length of a dash and its gap on the travel lines (Map.hx mcTravelLine) */
const DASH = 4;
const DASH_PERIOD = 8;

/** Island names (mcIsleName, Cs.hx COLOR_TEXT), bold as Map.hx writes them in <b> */
const NAME_STYLE: Partial<TextStyleOptions> = {
    fill: 0xff9900,
    fontSize: 10,
    fontWeight: "bold",
    fontFamily: UI_FONT,
};
const nameStyle = new TextStyle(NAME_STYLE);
/** The time to the hovered island, while a fleet is being sent (mcTimeTravel, tinted COLOR_LINE) */
const timeStyle = new TextStyle({
    fill: LINE_GOLD,
    fontSize: 10,
    fontWeight: "bold",
    fontFamily: UI_FONT,
});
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

/** The outline every ship of the map has (Map.hx newShip) */
const shipOutline = [new GlowFilter({ distance: 2, outerStrength: 4, color: SHIP_OUTLINE, quality: 0.3 })];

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

/** @returns the units of one player on the island */
function fleetOf(island: IslandInfo | undefined, ownerId: number | null): FleetInfo | undefined {
    return island?.attributes.fleets.find((fleet) => fleet.ownerId === ownerId);
}

function islandPos(island: IslandInfo): [number, number] {
    return [island.attributes.x + MARGIN, island.attributes.y + MARGIN];
}

/** @returns where the map opens: on the player's first island, or the middle of the world before they have one */
function homeCenter(gameInfo: GameInfo): { x: number; y: number } {
    const id = firstOwnIslandId(gameInfo);
    const home = id === undefined ? undefined : findIsland(gameInfo, id);
    if (!home) return { x: gameInfo.attributes.mapWidth / 2 + MARGIN, y: gameInfo.attributes.mapHeight / 2 + MARGIN };
    const [x, y] = islandPos(home);
    return { x, y };
}

/**
 * @returns before the game starts, whether the player may pick the island as a start island (Map.hx
 * initSettlerMode): only free ones, and none for someone who has not joined; null once the player has settled
 */
function settlerState(gameInfo: GameInfo, island: IslandInfo): "free" | "taken" | null {
    const phase = gamePhase(gameInfo);
    if (phase === "join") return "taken";
    if (phase !== "install") return null;
    return isFreeIsland(island) ? "free" : "taken";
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

/** @returns the islands a fleet being sent can reach, its own included (Map.hx getNeighbours) */
function reachableIds(gameInfo: GameInfo, send: SendMode): Set<number> {
    const from = findIsland(gameInfo, send.fromId);
    const ids = new Set<number>([send.fromId]);
    if (!from) return ids;
    for (const island of gameInfo.attributes.islands) {
        if (mapDistance(from.attributes, island.attributes) <= send.range) ids.add(Number(island.id));
    }
    return ids;
}

/** @returns the colour of a life bar: green, then yellow, orange and red as the unit loses life */
function lifeColor(ratio: number): number {
    if (ratio < 0.25) return 0xff0000;
    if (ratio < 0.5) return 0xff8800;
    if (ratio < 0.75) return 0xffff00;
    return 0x00ff00;
}

/** Where the ships of a group are, around its centre (archive/client/jeu/src/inter/Map.hx updateShipGroup) */
export function shipGroupLayout(count: number): {
    positions: { x: number; y: number }[];
    width: number;
    height: number;
} {
    if (count === 0) return { positions: [], width: 0, height: 0 };
    const cols = Math.ceil(Math.min(Math.sqrt(count), SHIP_MAX_COLS));
    const rows = Math.ceil(count / cols);
    const xmax = Math.min(count, cols);
    const dy = Math.min(SHIP_GROUP_HEIGHT / rows, SHIP_SPACING);
    const positions = [];
    for (let i = 0; i < count; i++) {
        positions.push({
            x: -((xmax - 1) * SHIP_SPACING) / 2 + (i % cols) * SHIP_SPACING,
            y: -((rows - 1) * dy) / 2 + Math.floor(i / cols) * dy,
        });
    }
    return { positions, width: xmax * SHIP_SPACING, height: rows * dy };
}

/** A thin bar above a ship (`PAR_DISPLAY_UNIT_LIFE`, archive/client/jeu/src/inter/Map.hx newShip) */
function LifeBar({ unit }: { unit: UnitInfo }) {
    const ratio = unit.maxLife > 0 ? Math.min(1, unit.life / unit.maxLife) : 0;
    const draw = useCallback(
        (g: Graphics) => {
            const width = SHIP_SPACING - 2;
            g.clear();
            g.rect(-width / 2, -12, width, 2).fill({ color: 0x000000, alpha: 0.7 });
            g.rect(-width / 2, -12, width * ratio, 2).fill(lifeColor(ratio));
        },
        [ratio],
    );
    return <pixiGraphics draw={draw} />;
}

/** @returns a phase in [0, 2π) that stays the same for a unit, so that the ships of a group bob apart */
function bobPhase(id: number): number {
    return ((id * 2654435761) % 628) / 100;
}

/** A ship in its owner's colour; docked ships bob up and down (Map.hx newShip, updateShips) */
function MapShip({
    unit,
    x,
    y,
    color,
    bob,
    showLife,
}: {
    unit: UnitInfo;
    x: number;
    y: number;
    color: number;
    bob: boolean;
    showLife: boolean;
}) {
    const texture = useTexture(asset(`ship/icon/ic_${unit.type}.png`));
    const ref = useRef<Container>(null);
    const phase = useRef(bobPhase(unit.id));
    useTick({
        callback: (ticker) => {
            phase.current = (phase.current + 0.06 * ticker.deltaTime) % (Math.PI * 2);
            if (ref.current) ref.current.y = y + Math.cos(phase.current) * BOB_AMPLITUDE;
        },
        isEnabled: bob,
    });
    return (
        <pixiContainer ref={ref} x={x} y={y}>
            <pixiSprite texture={texture} anchor={0.5} tint={color} />
            {showLife && <LifeBar unit={unit} />}
        </pixiContainer>
    );
}

/** A white glow that pulses on the selected fleet (archive/client/jeu/src/inter/pan/Fleet.hx update) */
function usePulsingGlow(color: number, enabled: boolean, base: number, amplitude: number): Filter[] {
    const filter = useMemo(
        () => new GlowFilter({ distance: 8, outerStrength: base, color, quality: 0.3 }),
        [color, base],
    );
    const phase = useRef(0);
    useTick({
        callback: (ticker) => {
            phase.current = (phase.current + 0.07 * ticker.deltaTime) % (Math.PI * 2);
            // eslint-disable-next-line react-hooks/immutability -- a Pixi filter, animated in place on each frame
            filter.outerStrength = base + (0.5 + Math.cos(phase.current) * 0.5) * amplitude;
        },
        isEnabled: enabled,
    });
    useEffect(
        () => () => {
            filter.destroy();
        },
        [filter],
    );
    return useMemo(() => (enabled ? [filter] : []), [enabled, filter]);
}

/** A group of ships of one owner, centred on (x, y) */
function ShipGroup({
    units,
    ownerId,
    x,
    y,
    selected,
    docked,
    showLife,
    interactive,
    onClick,
}: {
    units: UnitInfo[];
    ownerId: number;
    x: number;
    y: number;
    selected: boolean;
    docked: boolean;
    showLife: boolean;
    interactive: boolean;
    onClick: () => void;
}) {
    const layout = shipGroupLayout(units.length);
    const glow = usePulsingGlow(0xffffff, selected, 1, 3);
    const filters = useMemo(() => [...shipOutline, ...glow], [glow]);
    // Map.hx newShipGroup `but`: the whole group can be clicked, gaps included
    const hitArea = useMemo(
        () => new Rectangle(-layout.width / 2 - 2, -layout.height / 2 - 2, layout.width + 4, layout.height + 4),
        [layout.width, layout.height],
    );
    const color = playerColor(ownerId);
    return (
        <pixiContainer
            x={x}
            y={y}
            filters={filters}
            hitArea={hitArea}
            eventMode={interactive ? "static" : "none"}
            cursor="pointer"
            onPointerDown={onClick}
        >
            {units.map((unit, idx) => {
                const p = layout.positions[idx] ?? { x: 0, y: 0 };
                return (
                    <MapShip key={unit.id} unit={unit} x={p.x} y={p.y} color={color} bob={docked} showLife={showLife} />
                );
            })}
        </pixiContainer>
    );
}

/** @returns the docked fleets of an island, the player's first, with where each group is centred */
function dockedGroups(fleets: FleetInfo[], playerId: number | null): { fleet: FleetInfo; dx: number }[] {
    const shown = fleets
        .filter((f) => f.units.length > 0)
        .sort((a, b) => Number(b.ownerId === playerId) - Number(a.ownerId === playerId));
    const widths = shown.map((f) => shipGroupLayout(f.units.length).width);
    const total = widths.reduce((sum, w) => sum + w, 0) + GROUP_GAP * Math.max(0, shown.length - 1);
    let left = -total / 2;
    return shown.map((fleet, i) => {
        const width = widths[i] ?? 0;
        const dx = left + width / 2;
        left += width + GROUP_GAP;
        return { fleet, dx };
    });
}

/** @returns where a fleet in flight is now, on its way from its start to its destination */
function travelPoint(gameInfo: GameInfo, travel: TravelInfo, nowMs: number): { x: number; y: number } | null {
    const start = findIsland(gameInfo, travel.startId);
    const dest = findIsland(gameInfo, travel.destId);
    if (!start || !dest) return null;
    const progress = travelProgress(gameInfo, travel, nowMs);
    const [sx, sy] = islandPos(start);
    const [ex, ey] = islandPos(dest);
    return { x: sx + (ex - sx) * progress, y: sy + (ey - sy) * progress };
}

/** @returns where the selected fleet is drawn on the map: the centre of its group of ships */
function fleetPoint(gameInfo: GameInfo, selection: FleetSelection, nowMs: number): { x: number; y: number } | null {
    if (selection.kind === "travel") {
        const travel = gameInfo.attributes.travels.find((t) => t.id === selection.travelId);
        return travel ? travelPoint(gameInfo, travel, nowMs) : null;
    }
    const island = findIsland(gameInfo, selection.islandId);
    if (!island) return null;
    const group = dockedGroups(island.attributes.fleets, gameInfo.attributes.playerId).find(
        (g) => g.fleet.ownerId === selection.ownerId,
    );
    if (!group) return null;
    const [x, y] = islandPos(island);
    return { x: x + group.dx, y: y - DOCKED_FLEET_Y };
}

function Island({
    island,
    playerId,
    settings,
    selectedOwnerId,
    moveState,
    settler,
    onClick,
    onHover,
    onFleetSelected,
}: {
    island: IslandInfo;
    playerId: number | null;
    settings: Settings;
    /** The owner of the island's fleet shown in the panel */
    selectedOwnerId: number | null;
    /** While a fleet is being sent: whether it can reach this island */
    moveState: "none" | "reachable" | "unreachable";
    /** Before the game: whether the player may take this island as a start island; null once it has started */
    settler: "free" | "taken" | null;
    onClick: (island: IslandInfo) => void;
    onHover: (island: IslandInfo, hovered: boolean) => void;
    onFleetSelected: (island: IslandInfo, ownerId: number) => void;
}) {
    const [hovered, setHovered] = useState(false);
    const grid = island.attributes.grid;
    const center = useMemo(() => getGridCenterTile(grid), [grid]);
    const { max } = useMemo(() => getMinMaxGrid(grid), [grid]);
    // Map.hx updateMoveMode: the islands in range glow yellow
    const moveGlow = usePulsingGlow(MOVE_YELLOW, moveState === "reachable", 1, 3);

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
    const groups = dockedGroups(island.attributes.fleets, playerId);
    const labelY = ((max.y + 1) * TILE_SIZE) / 2;
    const clickable = moveState !== "unreachable" && settler !== "taken";

    return (
        <pixiContainer x={x} y={y}>
            <pixiGraphics
                draw={draw}
                filters={settler === "free" && hovered ? SETTLER_GLOW : moveGlow}
                eventMode={clickable ? "static" : "none"}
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
            {groups.map(({ fleet, dx }) => (
                <ShipGroup
                    key={fleet.ownerId}
                    units={fleet.units}
                    ownerId={fleet.ownerId}
                    x={dx}
                    y={-DOCKED_FLEET_Y}
                    selected={selectedOwnerId === fleet.ownerId}
                    docked
                    showLife={settings.unitLifeOnMap}
                    interactive={moveState === "none"}
                    onClick={() => {
                        onFleetSelected(island, fleet.ownerId);
                    }}
                />
            ))}
            {settings.islandInfoOnMap && (
                <pixiText text={island.attributes.name} y={labelY} style={nameStyle} anchor={0.5} />
            )}
            {settings.islandInfoOnMap && island.attributes.owner && (
                <OwnerName name={island.attributes.owner.name} playerId={island.attributes.owner.id} y={labelY + 13} />
            )}
        </pixiContainer>
    );
}

/**
 * The owner of an island, in their colour, under its name (Map.hx drawPlanet `playerField`): plain text,
 * so not bold
 */
function OwnerName({ name, playerId, y }: { name: string; playerId: number; y: number }) {
    const style = useMemo(
        () => new TextStyle({ ...NAME_STYLE, fontWeight: "normal", fill: playerColor(playerId) }),
        [playerId],
    );
    return <pixiText text={`(${name})`} y={y} style={style} anchor={0.5} />;
}

/**
 * A dashed line from (x1, y1) to (x2, y2) whose dashes run towards the end, with an arrowhead there
 * (archive/client/jeu/src/inter/Map.hx mcTravelLine, updateShips)
 */
function DashedLine({
    x1,
    y1,
    x2,
    y2,
    color,
    width = 1,
    alpha = 1,
    arrow = false,
    filters,
}: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: number;
    width?: number;
    alpha?: number;
    arrow?: boolean;
    filters?: Filter[];
}) {
    const ref = useRef<Graphics>(null);
    const offset = useRef(0);
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            const length = Math.hypot(x2 - x1, y2 - y1);
            if (length < 1) return;
            const ux = (x2 - x1) / length;
            const uy = (y2 - y1) / length;
            for (let d = offset.current - DASH_PERIOD; d < length; d += DASH_PERIOD) {
                const from = Math.max(0, d);
                const to = Math.min(length, d + DASH);
                if (to <= from) continue;
                g.moveTo(x1 + ux * from, y1 + uy * from);
                g.lineTo(x1 + ux * to, y1 + uy * to);
            }
            g.stroke({ width, color, alpha });
            if (arrow) {
                const size = 5;
                g.poly([
                    x2,
                    y2,
                    x2 - ux * size * 1.6 - uy * size,
                    y2 - uy * size * 1.6 + ux * size,
                    x2 - ux * size * 1.6 + uy * size,
                    y2 - uy * size * 1.6 - ux * size,
                ]);
                g.fill({ color, alpha });
            }
        },
        [x1, y1, x2, y2, color, width, alpha, arrow],
    );
    useTick((ticker) => {
        offset.current = (offset.current + 0.5 * ticker.deltaTime) % DASH_PERIOD;
        if (ref.current) draw(ref.current);
    });
    return <pixiGraphics ref={ref} draw={draw} filters={filters} />;
}

/** A fleet in flight: its route to its destination, and its ships where they are now */
function Travel({
    gameInfo,
    travel,
    nowMs,
    selected,
    showLife,
    interactive,
    onSelected,
}: {
    gameInfo: GameInfo;
    travel: TravelInfo;
    nowMs: number;
    selected: boolean;
    showLife: boolean;
    interactive: boolean;
    onSelected: (travel: TravelInfo) => void;
}) {
    const dest = findIsland(gameInfo, travel.destId);
    const point = travelPoint(gameInfo, travel, nowMs);
    if (!dest || !point) return null;
    const { x, y } = point;
    const [ex, ey] = islandPos(dest);
    return (
        <>
            <DashedLine x1={x} y1={y} x2={ex} y2={ey} color={playerColor(travel.ownerId)} alpha={0.9} arrow />
            <ShipGroup
                units={travel.units}
                ownerId={travel.ownerId}
                x={x}
                y={y}
                selected={selected}
                docked={false}
                showLife={showLife}
                interactive={interactive}
                onClick={() => {
                    onSelected(travel);
                }}
            />
        </>
    );
}

/** The faint disc of the selected ships' range around their island (Map.hx traceRange) */
function RangeDisc({ x, y, range }: { x: number; y: number; range: number }) {
    const filters = useMemo(() => [new BlurFilter({ strength: 16 })], []);
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            g.circle(0, 0, range).fill({ color: 0xffffff, alpha: 0.1 });
        },
        [range],
    );
    return <pixiGraphics draw={draw} x={x} y={y} filters={filters} blendMode="add" />;
}

/** The time to an island, in a dark box with a gold border (Map.hx mcTimeTravel) */
function TimeBox({ text, x, y }: { text: string; x: number; y: number }) {
    const width = Math.max(60, text.length * 7 + 16);
    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            g.rect(-width / 2, -8, width, 16).fill({ color: 0x2a1d05, alpha: 0.85 });
            g.stroke({ width: 1, color: LINE_GOLD });
        },
        [width],
    );
    return (
        <pixiContainer x={x} y={y}>
            <pixiGraphics draw={draw} />
            <pixiText text={text} style={timeStyle} anchor={0.5} />
        </pixiContainer>
    );
}

/**
 * While a fleet is being sent: a faint line to every island in range, and a bright dashed line with the
 * travel time to the hovered one (archive/client/jeu/src/inter/Map.hx traceNearLayer, rollOverMove). The lines
 * go under the islands, the time over them and their fleets.
 */
function SendOverlay({
    gameInfo,
    send,
    reachable,
    hoveredId,
    layer,
}: {
    gameInfo: GameInfo;
    send: SendMode;
    reachable: ReadonlySet<number>;
    hoveredId: number | null;
    layer: "lines" | "time";
}) {
    const { t } = useTranslation("client");
    const from = findIsland(gameInfo, send.fromId);
    const to = hoveredId !== null && reachable.has(hoveredId) ? findIsland(gameInfo, hoveredId) : undefined;
    const glow = useMemo(
        () => [new GlowFilter({ distance: 8, outerStrength: 2, color: MOVE_YELLOW, quality: 0.3 })],
        [],
    );

    const draw = useCallback(
        (g: Graphics) => {
            g.clear();
            if (!from) return;
            const [fx, fy] = islandPos(from);
            for (const id of reachable) {
                const island = findIsland(gameInfo, id);
                if (!island || id === send.fromId) continue;
                g.moveTo(fx, fy);
                g.lineTo(...islandPos(island));
            }
            g.stroke({ width: 1, color: LINE_GOLD, alpha: 0.45 });
        },
        [gameInfo, from, reachable, send.fromId],
    );

    if (!from) return null;
    const [fx, fy] = islandPos(from);
    let label = null;
    if (to) {
        const [tx, ty] = islandPos(to);
        const text =
            to === from
                ? t("map.cancel")
                : formatShortDuration(ticksToMs(gameInfo, previewTicks(gameInfo, send, from, to)));
        label = <TimeBox text={text} x={tx} y={ty - 10} />;
    }
    if (layer === "time") return label;
    return (
        <>
            <pixiGraphics draw={draw} />
            {to && to !== from && (
                <DashedLine
                    x1={fx}
                    y1={fy}
                    x2={islandPos(to)[0]}
                    y2={islandPos(to)[1]}
                    color={MOVE_YELLOW}
                    filters={glow}
                />
            )}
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
    range,
    hoveredId,
    nowMs,
    settings,
    follow,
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
    /** The range of the ships selected in the panel, around their island */
    range: { islandId: number; range: number } | null;
    hoveredId: number | null;
    nowMs: number;
    /** The selected fleet, which the view follows while its panel is open */
    follow: { x: number; y: number } | null;
    onIslandHovered: (island: IslandInfo, hovered: boolean) => void;
    onFleetSelected: (island: IslandInfo, ownerId: number) => void;
    onTravelSelected: (travel: TravelInfo) => void;
    onIslandSelected: (island: IslandInfo) => void;
}) {
    const { islands, travels, playerId } = gameInfo.attributes;
    const worldWidth = gameInfo.attributes.mapWidth + 2 * MARGIN;
    const worldHeight = gameInfo.attributes.mapHeight + 2 * MARGIN;
    const reachable = useMemo(() => (send ? reachableIds(gameInfo, send) : null), [gameInfo, send]);
    const rangeIsland = range ? findIsland(gameInfo, range.islandId) : undefined;
    const { width: stageWidth, height: stageHeight } = useStageSize();

    return (
        <Application width={stageWidth} height={stageHeight} useBackBuffer>
            <StageResize width={stageWidth} height={stageHeight} />
            <PixiViewport
                width={stageWidth}
                height={stageHeight}
                worldWidth={worldWidth}
                worldHeight={worldHeight}
                initialCenter={homeCenter(gameInfo)}
                follow={follow}
            >
                <WorldBackground width={worldWidth} height={worldHeight} />
                {range && rangeIsland && !send && (
                    <RangeDisc x={islandPos(rangeIsland)[0]} y={islandPos(rangeIsland)[1]} range={range.range} />
                )}
                {send && reachable && (
                    <SendOverlay
                        gameInfo={gameInfo}
                        send={send}
                        reachable={reachable}
                        hoveredId={hoveredId}
                        layer="lines"
                    />
                )}
                {islands.map((island) => {
                    const id = Number(island.id);
                    let moveState: "none" | "reachable" | "unreachable" = "none";
                    if (reachable) moveState = reachable.has(id) ? "reachable" : "unreachable";
                    return (
                        <Island
                            key={island.id}
                            island={island}
                            playerId={playerId}
                            settings={settings}
                            selectedOwnerId={
                                selection?.kind === "island" && selection.islandId === id ? selection.ownerId : null
                            }
                            moveState={moveState}
                            settler={settlerState(gameInfo, island)}
                            onClick={onIslandSelected}
                            onHover={onIslandHovered}
                            onFleetSelected={onFleetSelected}
                        />
                    );
                })}
                {travels.map((travel) => (
                    <Travel
                        key={travel.id}
                        gameInfo={gameInfo}
                        travel={travel}
                        nowMs={nowMs}
                        selected={selection?.kind === "travel" && selection.travelId === travel.id}
                        showLife={settings.unitLifeOnMap}
                        interactive={!send}
                        onSelected={onTravelSelected}
                    />
                ))}
                {send && reachable && (
                    <SendOverlay
                        gameInfo={gameInfo}
                        send={send}
                        reachable={reachable}
                        hoveredId={hoveredId}
                        layer="time"
                    />
                )}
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
    const { t } = useTranslation("client");
    const { playerId, travels } = gameInfo.attributes;
    const { technologies, targetPercents } = gameInfo.attributes.playerResources;
    const [selection, setSelection] = useState<Selection | null>(null);
    const [send, setSend] = useState<SendMode | null>(null);
    const [hoveredId, setHoveredId] = useState<number | null>(null);
    const [options, setOptions] = useState<TravelOptions>(DEFAULT_OPTIONS);
    // The ships selected in the panel, whose range the map shows
    const [rangeUnitIds, setRangeUnitIds] = useState<number[]>([]);
    const nowMs = useNow(travels.length > 0);
    const { ask, box } = useConfirm();

    async function order(request: () => Promise<void>) {
        try {
            await request();
        } catch (err) {
            notify(err instanceof ApiError ? err.message : t("error.unreachable"));
        }
        refreshGame();
    }

    function closePanel() {
        setSelection(null);
        setSend(null);
        setOptions(DEFAULT_OPTIONS);
    }

    // Escape leaves the choice of a destination, as clicking the fleet's island does
    useEffect(() => {
        if (!send) return;
        function onKeyDown(event: KeyboardEvent) {
            if (event.key === "Escape") setSend(null);
        }
        window.addEventListener("keydown", onKeyDown);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [send]);

    function pickDestination(island: IslandInfo) {
        if (!send) return;
        const destId = Number(island.id);
        if (destId === send.fromId) {
            setSend(null);
            return;
        }
        const request = { islandId: send.fromId, units: send.unitIds, destId, options };
        const go = () => {
            closePanel();
            void order(() => remote.startTravel(request));
        };
        const from = findIsland(gameInfo, send.fromId);
        if (from?.attributes.owner?.id === playerId) {
            go();
            return;
        }
        // Map.hx selectMove: Lang.hx SEND_FLEET_CONFIRM, ARE_YOU_SURE_BACK_UNAVAILABLE
        ask({
            title: t("fleet.sendTitle"),
            text: t("fleet.sendNoReturn"),
            onYes: go,
            onNo: () => {
                setSend(null);
            },
        });
    }

    function cycle(step: number) {
        const next = cycleFleet(playerFleets(gameInfo, Date.now()), selection, step);
        setSend(null);
        setOptions(DEFAULT_OPTIONS);
        setSelection(next);
    }

    const onSelectionChange = useCallback((unitIds: number[]) => {
        setRangeUnitIds(unitIds);
    }, []);

    // Read the fleet from the latest game info so the panel stays up to date
    const selectedIsland = selection?.kind === "island" ? findIsland(gameInfo, selection.islandId) : undefined;
    const docked = selection?.kind === "island" ? fleetOf(selectedIsland, selection.ownerId) : undefined;
    const travel = selection?.kind === "travel" ? travels.find((t) => t.id === selection.travelId) : undefined;

    let panel = null;
    let range: { islandId: number; range: number } | null = null;
    if (selectedIsland && docked && docked.units.length > 0 && !send) {
        const fromId = Number(selectedIsland.id);
        const own = docked.ownerId === playerId;
        let mode: FleetPanelMode = { kind: "foreign" };
        if (own) {
            mode = {
                kind: "stationed",
                islandIsFree: selectedIsland.attributes.owner === null,
                onSend: (unitIds) => {
                    const units = docked.units.filter((u) => unitIds.includes(u.id));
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
            const rangeUnits = docked.units.filter((u) => rangeUnitIds.includes(u.id));
            if (rangeUnits.length > 0) range = { islandId: fromId, range: fleetRange(rangeUnits, technologies) };
        }
        panel = (
            <FleetInfoPanel
                key={`island-${selectedIsland.id}-${docked.ownerId.toString()}`}
                units={docked.units}
                targetPercents={targetPercents}
                options={options}
                onOptionsChange={setOptions}
                mode={mode}
                onConfirm={ask}
                onCycle={own ? cycle : undefined}
                onSelectionChange={own ? onSelectionChange : undefined}
            />
        );
    } else if (travel) {
        const own = travel.ownerId === playerId;
        const origin = findIsland(gameInfo, travel.originId);
        const mode: FleetPanelMode = own
            ? {
                  kind: "travel",
                  canCancel: !travel.isReturning && origin?.attributes.owner?.id === playerId,
                  onCancel: () => {
                      void order(() => remote.cancelTravel(travel.id));
                  },
              }
            : { kind: "foreign" };
        const arrivalMs = gameInfo.attributes.startTime + ticksToMs(gameInfo, travel.move.end);
        panel = (
            <FleetInfoPanel
                key={`travel-${travel.id.toString()}`}
                units={travel.units}
                targetPercents={targetPercents}
                options={travel.options}
                onOptionsChange={(changed) => {
                    void order(() => remote.modifyTravel(travel.id, changed));
                }}
                mode={mode}
                onConfirm={ask}
                remainingMs={arrivalMs - nowMs}
                onCycle={own ? cycle : undefined}
            />
        );
    }

    return (
        <div className="screen" id="map-screen">
            <WorldRenderer
                gameInfo={gameInfo}
                selection={selection}
                send={send}
                range={range}
                hoveredId={hoveredId}
                nowMs={nowMs}
                settings={settings}
                follow={panel && selection ? fleetPoint(gameInfo, selection, nowMs) : null}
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
                onFleetSelected={(island, ownerId) => {
                    const id = Number(island.id);
                    if (selection?.kind === "island" && selection.islandId === id && selection.ownerId === ownerId) {
                        closePanel();
                    } else {
                        setOptions(DEFAULT_OPTIONS);
                        setSelection({ kind: "island", islandId: id, ownerId });
                    }
                }}
                onTravelSelected={(selected) => {
                    setSelection({ kind: "travel", travelId: selected.id });
                }}
                onIslandHovered={(island, hovered) => {
                    setHoveredId(hovered ? Number(island.id) : null);
                }}
            />
            {/*
                closes the fleet panel on a click outside it, as the original mcBackBut (Inter.attachBackBut, from
                pan/Fleet.hx); it also keeps the map from being dragged while the view follows the fleet. It closes on the
                press, not the click: a tap that opened it is followed by mouse events whose click would land on it
            */}
            {panel && <div className="back-button" onPointerDown={closePanel} />}
            {panel}
            {box}
        </div>
    );
}
