import { BuildingType, Cost, Race, ShipCapacity, ShipType } from "Common/Data";
import Island from "./Island";

class ShipLogicBuilder {

    private ship: ShipLogic;

    constructor() {
        this.ship = new ShipLogic(Race.RACE0, ShipType.APICOPTER);
    }

    new(race: Race, type: ShipType): ShipLogicBuilder {
        this.ship = new ShipLogic(race, type);
        return this;
    }

    power(power: number): ShipLogicBuilder {
        this.ship.power = power;
        return this;
    }

    armor(armor: number): ShipLogicBuilder {
        this.ship.armor = armor;
        return this;
    }

    life(life: number): ShipLogicBuilder {
        this.ship.life = life;
        return this;
    }

    cost(cost: Cost): ShipLogicBuilder {
        this.ship.cost = cost;
        return this;
    }

    speed(speed: number): ShipLogicBuilder {
        this.ship.speed = speed;
        return this;
    }

    range(range: number): ShipLogicBuilder {
        this.ship.range = range;
        return this;
    }

    baseBuildTime(baseBuildTime: number): ShipLogicBuilder {
        this.ship.baseBuildTime = baseBuildTime;
        return this;
    }

    addBuildingRequirement(buildingRequirement: BuildingType): ShipLogicBuilder {
        this.ship.buildingRequirements.push(buildingRequirement);
        return this;
    }

    // addTechnologyRequirement(technologyRequirement: TechnoTypes): ShipLogicBuilder {


    build(): ShipLogic {
        return this.ship;
    }
}

class ShipLogic {
    race: Race;
    type: ShipType
    power = 0;
    speed = 0;
    armor = 0;
    range = 0;
    life = 100;
    baseBuildTime = 100;

    cost: Cost = { material: 0, ether: 0, population: 0 };

    buildingRequirements: BuildingType[] = [];
    // technologyRequirements: TechnoTypes[] = [];
    capacities: ShipCapacity[] = [];

    constructor(race: Race, type: ShipType) {
        this.race = race;
        this.type = type;
    }

    canBuild(island: Island): boolean {
        let player = island.owner
        if (player == null) return false;

        // check if player has enough resources
        return player.race == this.race
            && this.cost.material <= player.material
            && this.cost.ether <= player.ether
            && this.cost.population <= island.population
    }

    buildingRequirementsMet(island: Island): boolean {
        // TODO
        return true;
    }
}



export { ShipLogic, ShipLogicBuilder };