import { ConstructionOrder, IslandInfo, DataConstruct, ShipType, BuildingType, Construction } from "Common/Data";
import ConstructionOrderBtn from "./ConstructionOrderBtn";

import React from "react"



function Shipyard({ availableShips, onSelect }: { availableShips: ConstructionOrder[], onSelect: (type: ShipType) => void }) {
    function handleClick(order: ConstructionOrder) {
        onSelect(order.type as ShipType);
    }
    let baseImg = window.location.origin + "/assets/ship/square/";

    let ships = availableShips.map((shipInfo, idx) =>
        <React.Fragment key={idx} >
            <ConstructionOrderBtn img={baseImg + shipInfo.type + ".png"} order={shipInfo} onSelect={handleClick} />
        </React.Fragment>
    );

    return <div className="shipyard">
        {ships}
    </div>
}

function BuildingYard({ availableBuildings, onSelect }: { availableBuildings: ConstructionOrder[], onSelect: (type: BuildingType) => void }) {
    function handleClick(order: ConstructionOrder) {
        onSelect(order.type as BuildingType);
    }
    let baseImg = window.location.origin + "/assets/building/";
    let buildings = availableBuildings.map((info, idx) =>
        <React.Fragment key={idx} >
            <ConstructionOrderBtn img={baseImg + info.type + ".png"} order={info} onSelect={handleClick} />
        </React.Fragment>
    );

    return <div className="buildingyard">
        {buildings}
    </div>
}

function QueuedConstruct({ construct, first = false }: { construct: DataConstruct, first: boolean }) {
    let diff = construct.counter.end - Date.now();

    if (construct.counter.start === -1) {
        diff = construct.counter.end - construct.counter.start;
    }
    let hours = Math.floor(diff / 3600000);
    let minutes = Math.floor((diff - hours * 3600000) / 60000);
    let seconds = Math.floor((diff - hours * 3600000 - minutes * 60000) / 1000);

    let [time, setTime] = React.useState<string>("");

    if (first) {
        React.useEffect(() => {
            let timer = setInterval(() => {
                let diff = construct.counter.end - Date.now();
                let hours = Math.floor(diff / 3600000);
                let minutes = Math.floor((diff - hours * 3600000) / 60000);
                let seconds = Math.floor((diff - hours * 3600000 - minutes * 60000) / 1000);
                setTime(hours + "h " + minutes + "m " + seconds + "s");
            }, 1000);
            return () => {
                clearInterval(timer);
            }
        }, [time]);
    }
    if (diff < 0) {
        return <></>
    }


    return <div className="construct">
        <img className="bg" src="../assets/ui/race0/panel/cadre_chantier.png"></img>
        <span className="time-left">{time}</span>
        <div className="progress-bar"></div>
    </div>
}

function Yard({ yard }: { yard: DataConstruct[] }) {
    let constructs = yard.map((construct, index) =>
        <React.Fragment key={index} >
            <QueuedConstruct construct={construct} first={index == 0} />
        </React.Fragment>
    );
    return <div className="yard">
        {constructs}
    </div>
}

export default function IslandInfoPanel({
    islandInfo, showBuildingSelector,
    onBuildingSelected,
    onShipSelected,
}: {
    islandInfo: IslandInfo,
    showBuildingSelector: boolean
    onBuildingSelected: (type: BuildingType | null) => void,
    onShipSelected: (type: ShipType | null) => void
}) {
    let [currentPanel, setCurrentPanel] = React.useState("queue");

    function changePanel(panel: string) {
        if (showBuildingSelector && panel !== "buildings") {
            onBuildingSelected(null);
        }
        setCurrentPanel(panel);
    }

    let availableShips = islandInfo.attributes.availableConstructions.filter(
        (construct) => Construction.isShip(construct.type)
    );

    let availableBuildings = islandInfo.attributes.availableConstructions.filter(
        (construct) => Construction.isBuilding(construct.type)
    );

    let panel;
    if (showBuildingSelector) {
        panel = <BuildingYard availableBuildings={availableBuildings} onSelect={onBuildingSelected} />
    } else {
        if (currentPanel === "activity") {
        }
        else if (currentPanel === "ship") {
            panel = <Shipyard availableShips={availableShips} onSelect={onShipSelected} />
        }
        else if (currentPanel === "queue") {
            panel = <Yard yard={islandInfo.attributes.yard} />
        }
    }

    return <div className="infoPanel" id="island-info-panel">
        <h1 className="isle-title">{islandInfo.attributes.name}</h1>
        <ul className="resources">
            <li id="population">{islandInfo.attributes.population}</li>
            <li id="food">{islandInfo.attributes.food}</li>
            <li id="attack">{islandInfo.attributes.attack}</li>
            <li id="defense">{islandInfo.attributes.defense}</li>
        </ul>
        <ul className="nav-panel">
            <li id="activity" className={currentPanel === "activity" ? "active" : ""}
                onClick={() => changePanel("activity")}>
                <img src="../assets/ui/race0/panel/yard_activity.png"></img>
            </li>
            <li id="ship" className={currentPanel === "ship" ? "active" : ""}
                onClick={() => changePanel("ship")}>
                <img src="../assets/ui/race0/panel/yard_ship.png"></img>
            </li>
            <li id="yard" className={currentPanel === "queue" ? "active" : ""}
                onClick={() => changePanel("queue")}>
                <img src="../assets/ui/race0/panel/yard_building.png"></img>
            </li>
        </ul>
        <div className="yard-content">
            {panel}
        </div>
    </div>
}