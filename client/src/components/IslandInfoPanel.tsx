import { useEffect, useState } from "react";
import {
    isBuildingType,
    isShipType,
    type BuildingType,
    type ConstructionOrder,
    type DataConstruct,
    type IslandInfo,
    type ShipType,
} from "@skywar/common";
import { asset } from "../assets.ts";
import { useGame } from "../gameContext.ts";
import { constructionTimeLeft, formatDuration } from "../time.ts";
import { ConstructionOrderBtn } from "./ConstructionOrderBtn.tsx";

type Panel = "activity" | "ship" | "queue";

/** Build menu: the orders whose type passes `isType` */
function OrderList<T extends ShipType | BuildingType>({
    className,
    orders,
    imageDir,
    isType,
    onSelect,
}: {
    className: string;
    orders: ConstructionOrder[];
    imageDir: string;
    isType: (type: string) => type is T;
    onSelect: (type: T) => void;
}) {
    return (
        <div className={className}>
            {orders
                .filter((order) => isType(order.type))
                .map((order) => (
                    <ConstructionOrderBtn
                        key={order.type}
                        img={asset(`${imageDir}/${order.type}.png`)}
                        order={order}
                        onSelect={(o) => {
                            if (isType(o.type)) onSelect(o.type);
                        }}
                    />
                ))}
        </div>
    );
}

/** Build menu icon of a building or ship */
function constructionIcon(type: ShipType | BuildingType): string {
    return asset(isShipType(type) ? `ship/square/${type}.png` : `building/${type}.png`);
}

function QueuedConstruct({ construct }: { construct: DataConstruct }) {
    const { gameInfo } = useGame();
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const timer = setInterval(() => {
            setNow(Date.now());
        }, 1000);
        return () => {
            clearInterval(timer);
        };
    }, []);

    const waiting = construct.counter.start === -1;
    const ms = waiting
        ? (construct.counter.end - construct.counter.start) * gameInfo.attributes.tickDuration * 1000
        : constructionTimeLeft(gameInfo, construct, now);

    return (
        <div className={"construct" + (waiting ? " waiting" : "")}>
            <img className="bg" alt="" src={asset("ui/race0/panel/cadre_chantier.png")} />
            <img className="icon" alt={construct.type} src={constructionIcon(construct.type)} />
            <span className="time-left">{formatDuration(ms)}</span>
            <div className="progress-bar"></div>
        </div>
    );
}

export function IslandInfoPanel({
    islandInfo,
    showBuildingSelector,
    onBuildingSelected,
    onShipSelected,
}: {
    islandInfo: IslandInfo;
    showBuildingSelector: boolean;
    onBuildingSelected: (type: BuildingType | null) => void;
    onShipSelected: (type: ShipType) => void;
}) {
    const [currentPanel, setCurrentPanel] = useState<Panel>("queue");

    function changePanel(panel: Panel) {
        if (showBuildingSelector) onBuildingSelected(null);
        setCurrentPanel(panel);
    }

    const available = islandInfo.attributes.availableConstructions;

    let panel = null;
    if (showBuildingSelector) {
        panel = (
            <OrderList
                className="buildingyard"
                orders={available}
                isType={isBuildingType}
                imageDir="building"
                onSelect={onBuildingSelected}
            />
        );
    } else if (currentPanel === "ship") {
        panel = (
            <OrderList
                className="shipyard"
                orders={available}
                isType={isShipType}
                imageDir="ship/square"
                onSelect={onShipSelected}
            />
        );
    } else if (currentPanel === "queue") {
        panel = (
            <div className="yard">
                {islandInfo.attributes.yard.map((construct, index) => (
                    <QueuedConstruct key={index} construct={construct} />
                ))}
            </div>
        );
    }

    const tab = (id: string, value: Panel, image: string, label: string) => (
        <li
            id={id}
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
                <li id="population">{islandInfo.attributes.population}</li>
                <li id="food">{islandInfo.attributes.food}</li>
                <li id="attack">{islandInfo.attributes.attack}</li>
                <li id="defense">{islandInfo.attributes.defense}</li>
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
