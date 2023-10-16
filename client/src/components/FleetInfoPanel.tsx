import { Fleet, Unit } from "Common/Data";

import React from "react"



function ShipIcon({ ship }: { ship: Unit }) {
    let lifeProgress = ship.life / ship.maxLife;
    return <div className="ship-icon">
        <img className="icon" src={window.location.origin + "/assets/ship/square/" + ship.type + ".png"} />
        {/* TODO: Add life bar */}
        <div className="life-bar" >
            <div className="progress" style={{ width: lifeProgress * 100 + "%" }}></div>
            <span className="life-bar-text">{ship.life + " / " + ship.maxLife}</span>
        </div>

    </div>
}

function ObjectiveSelector() {
    return <div className="objective-selector">
        <button className="send-fleet-btn">
            Continuer
        </button>
        <div className="objective" id="oneway">

        </div>
    </div>
}

function TargetSelector() {
    return <div className="target-selector">
    </div>
}

export default function FleetInfoPanel({
    fleet
}: {
    fleet: Fleet
}) {

    let ships = fleet.ships.map((ship, i) => {
        return <li key={i}><ShipIcon ship={ship} /></li>
    });


    return <div className="infoPanel" id="fleet-info-panel">
        <h1 className="isle-title">Flotte</h1>
        <ul className="ship-list">
            {ships}
        </ul>
        <ObjectiveSelector />
        <TargetSelector />

    </div>
}