import { Fleet, Unit } from "Common/Data";

import React from "react"


class ClientUnitWrapper {
    unit: Unit;
    selected: boolean;

    constructor(unit: Unit, selected: boolean) {
        this.unit = unit;
        this.selected = selected;

    }

}

function ShipIcon({ wrapper, onClick }: { wrapper: ClientUnitWrapper, onClick?: (wrapper: ClientUnitWrapper) => void }) {
    let unit = wrapper.unit;
    let lifeProgress = unit.life / unit.maxLife;
    return <div className={"ship-icon " + (wrapper.selected ? "selected" : "")} onClick={(e) => {
        if (onClick) {
            onClick(wrapper);
        }
    }}>
        <img className="icon" src={window.location.origin + "/assets/ship/square/" + unit.type + ".png"} />
        {/* TODO: Add life bar */}
        <div className="life-bar" >
            <div className="progress" style={{ width: lifeProgress * 100 + "%" }}></div>
            <span className="life-bar-text">{unit.life + " / " + unit.maxLife}</span>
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
    let [units, setUnits] = React.useState(fleet.units.map((unit, i) => {
        return new ClientUnitWrapper(unit, true);
    }));

    let ships = units.map((unit, i) => {
        return <li key={i}><ShipIcon wrapper={unit} onClick={(wrapper) => {
            let newUnits = [...units];
            newUnits.find((u) => u.unit.id === wrapper.unit.id)!.selected = !wrapper.selected;
            setUnits(newUnits);
        }} /></li>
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