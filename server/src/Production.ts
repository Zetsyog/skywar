import type { BuildingType, Cost, ShipType } from "@skywar/common";

export abstract class Production {
    /** Duration in ticks */
    duration: number;
    /** Tick at which the production started, -1 while waiting in the queue */
    start: number = -1;
    cost: Cost;
    abstract readonly type: BuildingType | ShipType;

    constructor(duration: number, cost: Cost) {
        this.duration = duration;
        this.cost = cost;
    }
}

export class BuildingProduction extends Production {
    readonly type: BuildingType;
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
    readonly type: ShipType;

    constructor(type: ShipType, duration: number, cost: Cost) {
        super(duration, cost);
        this.type = type;
    }
}
