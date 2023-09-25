import { ShipType } from "Common/Data";

class BattleShip {
    private type: ShipType;
    private lifepoints: number;
    private maxLifepoints: number;

    constructor(type: ShipType) {
        this.type = type;
        this.lifepoints = 10;
        this.maxLifepoints = 10;
    }
}

class Fleet {
    private owner_id: number;
    private ships: BattleShip[];

    constructor(owner_id: number) {
        this.owner_id = owner_id;
        this.ships = [];
    }

    addShip(type: ShipType, amount = 1) {
        for (var i = 0; i < amount; i++) {
            this.ships.push(new BattleShip(type));
        }
    }

    getShips() {
        return this.ships;
    }
}

export default Fleet;