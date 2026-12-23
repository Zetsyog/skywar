import { useEffect, useState, type ReactElement } from "react";
import {
    constructionName,
    isBuildingType,
    isShipType,
    IslandNewsKind,
    MAX_SHIP_ORDER,
    type AttackSummary,
    type BuildingType,
    type ConstructionOrder,
    type DataConstruct,
    type IslandInfo,
    type IslandNews,
    type PlayerInfo,
    type ShipType,
    type Tile,
} from "@skywar/common";
import { asset } from "../assets.ts";
import { useGame, useHelp } from "../gameContext.ts";
import { ISLAND_HELP, TAB_HELP } from "../help.ts";
import { geyserLacks } from "../lacks.ts";
import { constructionTimeLeft, formatDuration, yardTotalTime } from "../time.ts";
import { ConstructionOrderBtn } from "./ConstructionOrderBtn.tsx";
import { FightReport } from "./FightReport.tsx";

type Panel = "activity" | "ship" | "queue";

/** Build menu: the orders whose type passes `isType` */
function OrderList<T extends ShipType | BuildingType>({
    className,
    orders,
    imageDir,
    isType,
    extraReasons,
    onSelect,
}: {
    className: string;
    orders: ConstructionOrder[];
    imageDir: string;
    isType: (type: string) => type is T;
    extraReasons?: (type: T) => string[];
    onSelect: (type: T) => void;
}) {
    return (
        <div className={className}>
            {orders.map((order) => {
                const { type } = order;
                if (!isType(type)) return null;
                return (
                    <ConstructionOrderBtn
                        key={type}
                        img={asset(`${imageDir}/${type}.png`)}
                        order={order}
                        extraReasons={extraReasons?.(type)}
                        onSelect={() => {
                            onSelect(type);
                        }}
                    />
                );
            })}
        </div>
    );
}

/** Build menu icon of a building or ship */
function constructionIcon(type: ShipType | BuildingType): string {
    return asset(isShipType(type) ? `ship/square/${type}.png` : `building/${type}.png`);
}

/** A line of the yard panel: one item, or a stack of queued ships of the same type */
interface YardEntry {
    construct: DataConstruct;
    /** Index of the first item in the yard */
    index: number;
    count: number;
}

/**
 * Stack consecutive queued ships of the same type, as the original yard panel
 * does (archive/client/jeu/src/inter/pan/Yard.hx)
 */
export function stackYard(yard: DataConstruct[]): YardEntry[] {
    const entries: YardEntry[] = [];
    yard.forEach((construct, index) => {
        const last = entries.at(-1);
        const stacks =
            isShipType(construct.type) &&
            !construct.started &&
            last !== undefined &&
            !last.construct.started &&
            last.construct.type === construct.type;
        if (stacks) {
            last.count++;
        } else {
            entries.push({ construct, index, count: 1 });
        }
    });
    return entries;
}

/** The wall clock, updated every second */
function useClock(): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = setInterval(() => {
            setNow(Date.now());
        }, 1000);
        return () => {
            clearInterval(timer);
        };
    }, []);
    return now;
}

/** "Total time", under the yard (`PAR_DISPLAY_YARD_TOTAL_TIME`, Lang.hx END_CONSTRUCT) */
function YardTotalTime({ yard }: { yard: DataConstruct[] }) {
    const { gameInfo } = useGame();
    const now = useClock();
    return <p className="yard-total">Total time: {formatDuration(yardTotalTime(gameInfo, yard, now))}</p>;
}

function YardItem({
    entry,
    onCancel,
    onDragStart,
    onDrop,
}: {
    entry: YardEntry;
    onCancel: (group: boolean) => void;
    onDragStart: () => void;
    onDrop: () => void;
}) {
    const { gameInfo } = useGame();
    const now = useClock();
    const { construct, count } = entry;

    const waiting = !construct.started;
    const ms = waiting
        ? (construct.counter.end - construct.counter.start) * gameInfo.attributes.tickDuration * 1000
        : constructionTimeLeft(gameInfo, construct, now);
    const name = constructionName(construct.type);

    const classNames = ["construct"];
    if (waiting) classNames.push("waiting");
    if (construct.paused) classNames.push("paused");

    return (
        <div
            className={classNames.join(" ")}
            draggable
            onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                // Firefox only starts a drag with some data
                e.dataTransfer.setData("text/plain", entry.index.toString());
                onDragStart();
            }}
            onDragOver={(e) => {
                e.preventDefault();
            }}
            onDrop={(e) => {
                e.preventDefault();
                onDrop();
            }}
        >
            <img className="bg" alt="" src={asset("ui/race0/panel/cadre_chantier.png")} />
            <img className="icon" alt={construct.type} src={constructionIcon(construct.type)} />
            <span className="name">
                {name}
                {count > 1 && <span className="count"> ×{count}</span>}
            </span>
            <span className="time-left">{construct.paused ? "Paused" : formatDuration(ms)}</span>
            <div className="progress-bar" role="progressbar" aria-valuenow={Math.round(construct.progress * 100)}>
                <div className="progress" style={{ width: `${(construct.progress * 100).toString()}%` }} />
            </div>
            <button
                className="cancel"
                aria-label={`Cancel ${name}`}
                title={count > 1 ? "Cancel one (shift-click: cancel all)" : "Cancel"}
                onClick={(e) => {
                    onCancel(e.shiftKey);
                }}
            />
        </div>
    );
}

/** The yard: drag an item onto another to move it there */
function YardList({
    yard,
    onCancel,
    onSwap,
}: {
    yard: DataConstruct[];
    onCancel: (index: number, group: boolean) => void;
    onSwap: (index: number, dest: number) => void;
}) {
    const { settings } = useGame();
    const [dragged, setDragged] = useState<number | null>(null);
    return (
        <div className="yard">
            {stackYard(yard).map((entry) => (
                <YardItem
                    key={entry.index}
                    entry={entry}
                    onCancel={(group) => {
                        onCancel(entry.index, group);
                    }}
                    onDragStart={() => {
                        setDragged(entry.index);
                    }}
                    onDrop={() => {
                        if (dragged !== null && dragged !== entry.index) onSwap(dragged, entry.index);
                        setDragged(null);
                    }}
                />
            ))}
            {settings.yardTotalTime && yard.length > 0 && <YardTotalTime yard={yard} />}
        </div>
    );
}

function newsText(news: IslandNews, players: readonly PlayerInfo[]): string {
    const nameOf = (id: number | null) => players.find((p) => p.id === id)?.name ?? "A player";
    switch (news.kind) {
        case IslandNewsKind.STARVATION:
            return "An inhabitant starved";
        case IslandNewsKind.NEW_BUILDING:
            return `${constructionName(news.building)} built`;
        case IslandNewsKind.NEW_SHIP:
            return `${constructionName(news.ship)} built`;
        case IslandNewsKind.COLONIZE: {
            // Lang.hx COLONIZE
            const name = players.find((p) => p.id === news.playerId)?.name ?? "A player";
            return `${name} takes control of the island`;
        }
        case IslandNewsKind.ATTACK:
            return `${nameOf(news.attack.attackerId)} attacks the island`;
        case IslandNewsKind.ARCHIMORTAR:
            return `An Archimortar of ${nameOf(news.attack.attackerId)} hits the island`;
        case IslandNewsKind.DEFEAT:
            return `${nameOf(news.playerId)} razes the island of ${nameOf(news.ownerId)}`;
    }
}

/** What happened on the island, newest first; an attack opens its report */
function NewsList({ events }: { events: IslandNews[] }) {
    const { gameInfo } = useGame();
    const { startTime, tickDuration, players } = gameInfo.attributes;
    const [report, setReport] = useState<AttackSummary | null>(null);
    if (report) {
        return (
            <FightReport
                attack={report}
                players={players}
                onClose={() => {
                    setReport(null);
                }}
            />
        );
    }
    if (events.length === 0) return <p className="news-empty">Nothing happened yet</p>;
    return (
        <ul className="news">
            {events
                .map((news, i) => ({ news, key: i }))
                .reverse()
                .map(({ news, key }) => (
                    <li key={key}>
                        <time>{new Date(startTime + news.tick * tickDuration * 1000).toLocaleTimeString()}</time>{" "}
                        {newsText(news, players)}
                        {(news.kind === IslandNewsKind.ATTACK || news.kind === IslandNewsKind.ARCHIMORTAR) && (
                            <button
                                className="report-btn"
                                onClick={() => {
                                    setReport(news.attack);
                                }}
                            >
                                Report
                            </button>
                        )}
                    </li>
                ))}
        </ul>
    );
}

export function IslandInfoPanel({
    islandInfo,
    showBuildingSelector,
    selectedTile,
    buildingDetail = null,
    onBuildingSelected,
    onShipSelected,
    onCancel,
    onSwap,
    onDetailClosed,
}: {
    islandInfo: IslandInfo;
    showBuildingSelector: boolean;
    /** Tile chosen for the building selector, to show which buildings fit there */
    selectedTile?: Tile;
    /** Shown in place of the tabs' content, e.g. the details of the building clicked */
    buildingDetail?: ReactElement | null;
    onBuildingSelected: (type: BuildingType | null) => void;
    onShipSelected: (type: ShipType, count: number) => void;
    onCancel: (index: number, group: boolean) => void;
    onSwap: (index: number, dest: number) => void;
    onDetailClosed: () => void;
}) {
    const [currentPanel, setCurrentPanel] = useState<Panel>("queue");
    const help = useHelp();
    const [shipCount, setShipCount] = useState(1);

    function changePanel(panel: Panel) {
        if (showBuildingSelector) onBuildingSelected(null);
        if (buildingDetail) onDetailClosed();
        setCurrentPanel(panel);
    }

    const available = islandInfo.attributes.availableConstructions;

    let panel: ReactElement;
    if (buildingDetail) {
        panel = buildingDetail;
    } else if (showBuildingSelector) {
        panel = (
            <OrderList
                className="buildingyard"
                orders={available}
                isType={isBuildingType}
                imageDir="building"
                extraReasons={(type) => (selectedTile === undefined ? [] : geyserLacks(type, selectedTile))}
                onSelect={onBuildingSelected}
            />
        );
    } else if (currentPanel === "ship") {
        panel = (
            <>
                <label className="ship-count">
                    Ships per order{" "}
                    <input
                        type="number"
                        min={1}
                        max={MAX_SHIP_ORDER}
                        value={shipCount}
                        onChange={(e) => {
                            const value = Math.round(Number(e.target.value));
                            setShipCount(Math.min(MAX_SHIP_ORDER, Math.max(1, value || 1)));
                        }}
                    />
                </label>
                <OrderList
                    className="shipyard"
                    orders={available}
                    isType={isShipType}
                    imageDir="ship/square"
                    onSelect={(type) => {
                        onShipSelected(type, shipCount);
                    }}
                />
            </>
        );
    } else if (currentPanel === "queue") {
        panel = <YardList yard={islandInfo.attributes.yard} onCancel={onCancel} onSwap={onSwap} />;
    } else {
        panel = <NewsList events={islandInfo.attributes.events} />;
    }

    const tab = (id: string, value: Panel, image: string, label: string) => (
        <li
            id={id}
            title={help(TAB_HELP[value])}
            className={currentPanel === value ? "active" : ""}
            onClick={() => {
                changePanel(value);
            }}
        >
            <img alt={label} src={asset(`ui/race0/panel/${image}`)} />
        </li>
    );

    return (
        <div className="infoPanel" id="island-info-panel">
            <h1 className="isle-title">{islandInfo.attributes.name}</h1>
            <ul className="resources">
                <li id="population" title={help(ISLAND_HELP.population)}>
                    {islandInfo.attributes.population}
                </li>
                <li id="food" title={help(ISLAND_HELP.food)}>
                    {islandInfo.attributes.food}
                </li>
                <li id="attack" title={help(ISLAND_HELP.attack)}>
                    {islandInfo.attributes.attack}
                </li>
                <li id="defense" title={help(ISLAND_HELP.defense)}>
                    {islandInfo.attributes.defense}
                </li>
            </ul>
            <ul className="nav-panel">
                {tab("activity", "activity", "yard_activity.png", "Activity")}
                {tab("ship", "ship", "yard_ship.png", "Ships")}
                {tab("yard", "queue", "yard_building.png", "Yard")}
            </ul>
            <div className="yard-content">{panel}</div>
        </div>
    );
}
