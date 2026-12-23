import {
    Construction,
    type BuildingType,
    type ConstructionOrder,
    type DataConstruct,
    type IslandInfo,
    type ShipType,
} from "@skywar/common";
import { useEffect, useState } from "react";
import { asset } from "../assets.ts";
import { useGame } from "../GameContext.ts";
import ConstructionOrderBtn from "./ConstructionOrderBtn.tsx";
import { Utils } from "./Utils.ts";

type Panel = "activity" | "ship" | "queue";

function OrderList<T extends ShipType | BuildingType>({
    className,
    orders,
    imageDir,
    onSelect,
}: {
    className: string;
    orders: ConstructionOrder[];
    imageDir: string;
    onSelect: (type: T) => void;
}) {
    return (
        <div className={className}>
            {orders.map((order) => (
                <ConstructionOrderBtn
                    key={order.type}
                    img={asset(`${imageDir}/${order.type}.png`)}
                    order={order}
                    onSelect={(o) => onSelect(o.type as T)}
                />
            ))}
        </div>
    );
}

function QueuedConstruct({ construct }: { construct: DataConstruct }) {
    const { gameInfo } = useGame();
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);

    const waiting = construct.counter.start === -1;
    const ms = waiting
        ? (construct.counter.end - construct.counter.start) * gameInfo.attributes.tickDuration * 1000
        : Utils.constructionTimeLeft(gameInfo, construct, now);

    return (
        <div className={"construct" + (waiting ? " waiting" : "")}>
            <img className="bg" src={asset("ui/race0/panel/cadre_chantier.png")} />
            <span className="time-left">{Utils.toHHMMSS(ms)}</span>
            <div className="progress-bar"></div>
        </div>
    );
}

export default function IslandInfoPanel({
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
            <OrderList<BuildingType>
                className="buildingyard"
                orders={available.filter((c) => Construction.isBuilding(c.type))}
                imageDir="building"
                onSelect={onBuildingSelected}
            />
        );
    } else if (currentPanel === "ship") {
        panel = (
            <OrderList<ShipType>
                className="shipyard"
                orders={available.filter((c) => Construction.isShip(c.type))}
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

    const tab = (id: string, value: Panel, image: string) => (
        <li id={id} className={currentPanel === value ? "active" : ""} onClick={() => changePanel(value)}>
            <img src={asset(`ui/race0/panel/${image}`)} />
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
                {tab("activity", "activity", "yard_activity.png")}
                {tab("ship", "ship", "yard_ship.png")}
                {tab("yard", "queue", "yard_building.png")}
            </ul>
            <div className="yard-content">{panel}</div>
        </div>
    );
}
