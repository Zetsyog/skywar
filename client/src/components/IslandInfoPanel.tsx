import { ConstructionOrder, DataConstruct } from "Skywar/Data";
import { IslandInfo } from "Skywar/models/IslandInfo"
import ConstructionOrderBtn from "./ConstructionOrderBtn";

import React from "react"



function Shipyard({ availableShips }: { availableShips: ConstructionOrder[] }) {
    function handleClick(order: ConstructionOrder) {
        console.log("ordered", order.type);
    }
    let ships = availableShips.map((shipInfo, idx) =>
        <React.Fragment key={idx} >
            <ConstructionOrderBtn order={shipInfo} onSelect={handleClick} />
        </React.Fragment>
    );

    return <div className="shipyard">
        {ships}
    </div>
}

function QueuedConstruct({ construct }: { construct: DataConstruct }) {
    return <div className="construct">
        <img className="bg" src="../assets/ui/race0/panel/cadre_chantier.png"></img>
        <span className="time-left">0h 35m 20s</span>
        <div className="progress-bar"></div>
    </div>
}

function Yard({ yard }: { yard: DataConstruct[] }) {
    let constructs = yard.map((construct, index) =>
        <React.Fragment key={index} >
            <QueuedConstruct construct={construct} />
        </React.Fragment>
    );
    return <div className="yard">
        {constructs}
    </div>
}

export default function IslandInfoPanel({ islandInfo }: { islandInfo: IslandInfo }) {
    let [currentYard, setCurrentYard] = React.useState("queue");

    return <div className="infoPanel" id="island-info-panel">
        <h1 className="isle-title">{islandInfo.name}</h1>
        <ul className="resources">
            <li id="population">{islandInfo.population}</li>
            <li id="food">{islandInfo.food}</li>
            <li id="attack">{islandInfo.attack}</li>
            <li id="defense">{islandInfo.defense}</li>
        </ul>
        <ul className="nav-panel">
            <li id="activity" className={currentYard === "activity" ? "active" : ""}
                onClick={() => setCurrentYard("activity")}
            >
                <img src="../assets/ui/race0/panel/yard_activity.png"></img>
            </li>
            <li id="ship" className={currentYard === "ship" ? "active" : ""}
                onClick={() => setCurrentYard("ship")}>
                <img src="../assets/ui/race0/panel/yard_ship.png"></img>
            </li>
            <li id="yard" className={currentYard === "queue" ? "active" : ""}
                onClick={() => setCurrentYard("queue")}>
                <img src="../assets/ui/race0/panel/yard_building.png"></img>
            </li>
        </ul>
        <div className="yard-content">
            {currentYard === "ship" && <Shipyard availableShips={islandInfo.availableShips} />}
            {currentYard === "queue" && <Yard yard={islandInfo.yard} />}
        </div>
    </div>
}