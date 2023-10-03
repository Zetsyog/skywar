import { BuildingType, Cost, PlacedBuilding, ShipType } from "Common/Data";
import { type } from "os";

export class Production {
    duration: number;
    start: number = -1;
    cost: Cost;

    constructor(duration: number, cost: Cost) {
        this.duration = duration;
        this.cost = cost;
    }

}

export class BuildingProduction extends Production {
    type: BuildingType;
    x: number;
    y: number;

    constructor(type: BuildingType, x: number, y: number, duration: number, cost: Cost) {
        super(duration, cost);
        this.type = type;
        this.x = x;
        this.y = y;
    }
}

export class ShipProduction extends Production {
    type: ShipType;

    constructor(type: ShipType, duration: number, cost: Cost) {
        super(duration, cost);
        this.type = type;
    }
}