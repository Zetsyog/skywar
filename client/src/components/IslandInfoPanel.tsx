import { useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
    constructionName,
    isBuildingType,
    isShipType,
    MAX_SHIP_ORDER,
    type BuildingType,
    type ConstructionOrder,
    type EffectContext,
    type DataConstruct,
    type IslandInfo,
    type Lack,
    type ShipType,
    type Tile,
} from "@skywar/common";
import { asset } from "../assets.ts";
import { effectContext } from "../effects.ts";
import { useGame } from "../gameContext.ts";
import { islandHelp, tabHelp, yardCancelHelp, type TitledHelp } from "../help.ts";
import { useHint } from "../hint.ts";
import { useClock } from "../hooks/useClock.ts";
import { geyserLacks, lackText } from "../lacks.ts";
import type { Settings } from "../settings.ts";
import { constructionProgress, constructionTimeLeft, formatDuration, growthTimeLeft, yardTotalTime } from "../time.ts";
import { ConstructionHint } from "./ConstructionHint.tsx";
import { ConstructionOrderBtn } from "./ConstructionOrderBtn.tsx";
import { ConstructionPic } from "./ConstructionPic.tsx";
import { HintTitle } from "./HintTitle.tsx";
import { WarPanel } from "./WarPanel.tsx";

type Panel = "activity" | "ship" | "queue";

/**
 * A lack that keeps a construction out of the build menus: the original lists only what the island may
 * build (`availableBld`, `availableShp`), and leaves unmet requirements out rather than greying them. A missing
 * technology does so only with the technology mask; without it the construction is listed, and its hint says
 * which technology it needs (archive/client/jeu/src/Planet.hx, `PAR_TECHNO_MASK`). A missing building does so
 * unless the player chose to see those constructions, greyed (a change from the original).
 */
function isRequirementLack(lack: Lack, settings: Settings): boolean {
    if (lack.kind === "technology") return settings.technologyMask;
    if (lack.kind === "building") return !settings.showUnavailable;
    return lack.kind === "unique";
}

/**
 * Build menu: the orders whose type passes `isType`, without those whose requirements are unmet or that
 * `excluded` leaves out
 */
function OrderList<T extends ShipType | BuildingType>({
    className,
    orders,
    context,
    isType,
    excluded,
    onSelect,
}: {
    className: string;
    orders: ConstructionOrder[];
    /** Where the buildings would stand, for what they bring there */
    context?: EffectContext;
    isType: (type: string) => type is T;
    excluded?: (type: T) => boolean;
    onSelect: (type: T) => void;
}) {
    const { gameInfo, settings } = useGame();
    return (
        <div className={className}>
            {orders.map((order) => {
                const { type } = order;
                const hidden = order.lacks.some((lack) => isRequirementLack(lack, settings));
                if (!isType(type) || hidden || excluded?.(type)) return null;
                return (
                    <ConstructionOrderBtn
                        key={type}
                        order={order}
                        greyed={order.lacks.some((lack) => lack.kind === "building")}
                        context={context}
                        technologies={gameInfo.attributes.playerResources.technologies}
                        onSelect={() => {
                            onSelect(type);
                        }}
                    />
                );
            })}
        </div>
    );
}

/** A line of the yard panel: one item, or a stack of queued ships of the same type */
interface YardEntry {
    /** The first item of the stack */
    construct: DataConstruct;
    count: number;
}

/**
 * Stack consecutive queued ships of the same type, as the original yard panel does with `PAR_STACK_SHIP`
 * (archive/client/jeu/src/inter/pan/Yard.hx); without `stack`, one entry per item
 */
export function stackYard(yard: DataConstruct[], stack = true): YardEntry[] {
    const entries: YardEntry[] = [];
    for (const construct of yard) {
        const last = entries.at(-1);
        const stacks =
            stack &&
            isShipType(construct.type) &&
            !construct.started &&
            last !== undefined &&
            !last.construct.started &&
            last.construct.type === construct.type;
        if (stacks) {
            last.count++;
        } else {
            entries.push({ construct, count: 1 });
        }
    }
    return entries;
}

/** "Total time", under the yard (`PAR_DISPLAY_YARD_TOTAL_TIME`, Lang.hx END_CONSTRUCT) */
function YardTotalTime({ yard }: { yard: DataConstruct[] }) {
    const { gameInfo } = useGame();
    const now = useClock();
    const { t } = useTranslation("client");
    return (
        <p className="yard-total">
            {t("island.totalTime", { time: formatDuration(yardTotalTime(gameInfo, yard, now)) })}
        </p>
    );
}

function YardItem({
    entry,
    head,
    context,
    onCancel,
    onDragStart,
    onDrop,
}: {
    entry: YardEntry;
    /** The first item of the yard: the only one that progresses */
    head: boolean;
    /** The island and player, for what a building brings */
    context: EffectContext;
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
    const progress = head ? constructionProgress(gameInfo, construct, now) : construct.progress;

    const iconHint = useHint(
        <ConstructionHint
            type={construct.type}
            technologies={gameInfo.attributes.playerResources.technologies}
            waits={construct.waits.map(lackText)}
            context={context}
        />,
        { force: true },
    );
    const { t } = useTranslation("client");
    const cancelHelp = yardCancelHelp();
    const cancelHint = useHint(
        <HintTitle title={cancelHelp.title}>
            {cancelHelp.refund}
            {count > 1 && (
                <>
                    <br />
                    {cancelHelp.group}
                </>
            )}
        </HintTitle>,
    );

    const classNames = ["construct"];
    if (waiting) classNames.push("waiting");
    if (construct.paused) classNames.push("paused");
    const blocked = construct.waits.length > 0;
    if (blocked) classNames.push("blocked");
    let timeLeft = formatDuration(ms);
    if (construct.paused) timeLeft = t("island.paused");
    else if (blocked) timeLeft = t("island.waiting");

    return (
        <div
            className={classNames.join(" ")}
            draggable
            onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                // Firefox only starts a drag with some data
                e.dataTransfer.setData("text/plain", entry.construct.id.toString());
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
            <ConstructionPic className="icon" type={construct.type} {...iconHint} />
            <span className="name">
                {name}
                {count > 1 && <span className="count"> ×{count}</span>}
            </span>
            <span className="time-left">{timeLeft}</span>
            <div className="progress-bar" role="progressbar" aria-valuenow={Math.round(progress * 100)}>
                <div className="progress" style={{ width: `${(progress * 100).toString()}%` }} />
            </div>
            <button
                className="cancel"
                aria-label={t("island.cancelConstruction", { name })}
                {...cancelHint}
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
    context,
    onCancel,
    onSwap,
}: {
    yard: DataConstruct[];
    context: EffectContext;
    /** Cancel the item with this id, or with `group` its stack */
    onCancel: (id: number, group: boolean) => void;
    /** Move the item `id` to the place of the item `destId` */
    onSwap: (id: number, destId: number) => void;
}) {
    const { settings } = useGame();
    const [dragged, setDragged] = useState<number | null>(null);
    return (
        <div className="yard">
            {stackYard(yard, settings.stackShips).map((entry, index) => (
                <YardItem
                    key={entry.construct.id}
                    entry={entry}
                    head={index === 0}
                    context={context}
                    onCancel={(group) => {
                        onCancel(entry.construct.id, group);
                    }}
                    onDragStart={() => {
                        setDragged(entry.construct.id);
                    }}
                    onDrop={() => {
                        if (dragged !== null && dragged !== entry.construct.id) onSwap(dragged, entry.construct.id);
                        setDragged(null);
                    }}
                />
            ))}
            {settings.yardTotalTime && yard.length > 0 && <YardTotalTime yard={yard} />}
        </div>
    );
}

/** A tab of the panel, with its help */
function PanelTab({
    id,
    help,
    image,
    label,
    active,
    onSelect,
}: {
    id: string;
    help: TitledHelp;
    image: string;
    label: string;
    active: boolean;
    onSelect: () => void;
}) {
    const hint = useHint(<HintTitle title={help.title}>{help.text}</HintTitle>);
    return (
        <li id={id} className={active ? "active" : ""} {...hint} onClick={onSelect}>
            <img alt={label} src={asset(`ui/race0/panel/${image}`)} />
        </li>
    );
}

/** One of the island's counters, with its help (archive/client/jeu/src/inter/Board.hx getIsleFieldHint) */
function IslandCounter({ id, value, help }: { id: string; value: number; help: TitledHelp }) {
    const hint = useHint(<HintTitle title={help.title}>{help.text}</HintTitle>);
    return (
        <li id={id} {...hint}>
            {value}
        </li>
    );
}

/**
 * The population counter: its hint always says when the next inhabitant comes, and adds the help while it
 * is on (archive/client/jeu/src/inter/Board.hx getPopHint)
 */
function PopulationCounter({ islandInfo }: { islandInfo: IslandInfo }) {
    const { gameInfo, settings } = useGame();
    const { population, growth } = islandInfo.attributes;
    const { t } = useTranslation("client");
    const help = islandHelp("population");
    const hint = useHint(
        () =>
            (settings.inGameHelp || growth) && (
                <>
                    {settings.inGameHelp && <HintTitle title={help.title}>{help.text}</HintTitle>}
                    {growth && (
                        <span className="hint-center">
                            <b>{t("island.nextInhabitant")}</b>
                            <br />
                            {formatDuration(growthTimeLeft(gameInfo, growth))}
                        </span>
                    )}
                </>
            ),
        { force: true },
    );
    return (
        <li id="population" {...hint}>
            {population}
        </li>
    );
}

export function IslandInfoPanel({
    islandInfo,
    settling = false,
    showBuildingSelector,
    selectedTile,
    buildingDetail = null,
    open = false,
    onBuildingSelected,
    onShipSelected,
    onCancel,
    onSwap,
}: {
    islandInfo: IslandInfo;
    /** The player picks where their townhall stands on this free island: the panel only says so */
    settling?: boolean;
    showBuildingSelector: boolean;
    /** Tile chosen for the building selector, to show which buildings fit there */
    selectedTile?: Tile;
    /** Shown in place of the tabs and their content: the details of the building clicked (the original skin 2) */
    buildingDetail?: ReactElement | null;
    /** On a phone the board is a drawer: whether it is out (it is always on the screen in the frame) */
    open?: boolean;
    onBuildingSelected: (type: BuildingType | null) => void;
    onShipSelected: (type: ShipType, count: number) => void;
    /** Cancel the item with this id, or with `group` its stack */
    onCancel: (id: number, group: boolean) => void;
    /** Move the item `id` to the place of the item `destId` */
    onSwap: (id: number, destId: number) => void;
}) {
    const { gameInfo } = useGame();
    const [currentPanel, setCurrentPanel] = useState<Panel>("queue");
    const [shipCount, setShipCount] = useState(1);
    const { t } = useTranslation("client");
    const context = effectContext(gameInfo, islandInfo);

    const available = islandInfo.attributes.availableConstructions;

    let panel: ReactElement;
    if (showBuildingSelector) {
        panel = (
            <OrderList
                className="buildingyard"
                orders={available}
                context={context}
                isType={isBuildingType}
                excluded={(type) => selectedTile !== undefined && geyserLacks(type, selectedTile).length > 0}
                onSelect={onBuildingSelected}
            />
        );
    } else if (currentPanel === "ship") {
        panel = (
            <>
                <label className="ship-count">
                    {t("island.shipsPerOrder")}{" "}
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
                    onSelect={(type) => {
                        onShipSelected(type, shipCount);
                    }}
                />
            </>
        );
    } else if (currentPanel === "queue") {
        panel = <YardList yard={islandInfo.attributes.yard} context={context} onCancel={onCancel} onSwap={onSwap} />;
    } else {
        panel = <WarPanel events={islandInfo.attributes.events} />;
    }

    const tab = (id: string, value: Panel, image: string, label: string) => (
        <PanelTab
            id={id}
            help={tabHelp(value)}
            image={image}
            label={label}
            active={currentPanel === value}
            onSelect={() => {
                setCurrentPanel(value);
            }}
        />
    );

    return (
        // The original's skins (Board.setSkin): 2 for a building's details, 1 for the build menu, which has no tabs
        <div
            className={
                (buildingDetail
                    ? "infoPanel building-detail"
                    : showBuildingSelector
                      ? "infoPanel build-menu"
                      : "infoPanel") + (open ? " open" : "")
            }
            id="island-info-panel"
        >
            <h1 className="isle-title">{islandInfo.attributes.name}</h1>
            <ul className="resources">
                <PopulationCounter islandInfo={islandInfo} />
                <IslandCounter id="food" value={islandInfo.attributes.food} help={islandHelp("food")} />
                <IslandCounter id="attack" value={islandInfo.attributes.attack} help={islandHelp("attack")} />
                <IslandCounter id="defense" value={islandInfo.attributes.defense} help={islandHelp("defense")} />
            </ul>
            {settling && <p className="settle-hint">{t("status.placeTownhall")}</p>}
            {!settling &&
                (buildingDetail ?? (
                    <>
                        {!showBuildingSelector && (
                            <ul className="nav-panel">
                                {tab("activity", "activity", "yard_activity.png", t("island.tab.activity"))}
                                {tab("ship", "ship", "yard_ship.png", t("island.tab.ship"))}
                                {tab("yard", "queue", "yard_building.png", t("island.tab.queue"))}
                            </ul>
                        )}
                        <div className="yard-content">{panel}</div>
                    </>
                ))}
        </div>
    );
}
