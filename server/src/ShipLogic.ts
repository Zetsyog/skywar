import { BuildingType, Race, ShipCapacityType, ShipType, type Cost, type ShipCapacity } from "@skywar/common";
import type { GameLogic } from "./GameLogic.ts";

export class ShipLogicBuilder {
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

    addCapacity(kind: ShipCapacityType, n: number = 0): ShipLogicBuilder {
        this.ship.capacities.push({ kind: kind, n: n });
        return this;
    }

    build(): ShipLogic {
        return this.ship;
    }
}

export class ShipLogic {
    race: Race;
    type: ShipType;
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
}

export function registerOriginalShips(logic: GameLogic) {
    const builder = new ShipLogicBuilder();
    /*****************************************************
     * RACE0 Ships
     ***************************************************** */
    // TODO: add all ships
    // Apicopter
    logic.registerShip(
        builder
            .new(Race.RACE0, ShipType.APICOPTER)
            .power(5)
            .life(20)
            .armor(0)
            .speed(200)
            .range(300)
            .cost({ material: 30, ether: 0, population: 1 })
            .baseBuildTime(50)
            .addBuildingRequirement(BuildingType.WORKSHOP)
            .build(),
    );

    // Drakkar
    logic.registerShip(
        builder
            .new(Race.RACE0, ShipType.DRAKKAR)
            .power(15)
            .life(60)
            .armor(1)
            .speed(100)
            .range(400)
            .cost({ material: 90, ether: 0, population: 2 })
            .baseBuildTime(160)
            .addBuildingRequirement(BuildingType.WORKSHOP)
            .addBuildingRequirement(BuildingType.WEAVER)
            .build(),
    );

    // Balloon
    logic.registerShip(
        builder
            .new(Race.RACE0, ShipType.BALLOON)
            .power(0)
            .life(25)
            .armor(0)
            .speed(100)
            .range(300)
            .cost({ material: 30, ether: 20, population: 5 })
            .baseBuildTime(100)
            .addBuildingRequirement(BuildingType.WEAVER)
            .addCapacity(ShipCapacityType.Colonization)
            .build(),
    );

    // Bomber
    logic.registerShip(
        builder
            .new(Race.RACE0, ShipType.BOMBER)
            .power(0)
            .life(25)
            .armor(0)
            .speed(100)
            .range(300)
            .cost({ material: 40, ether: 20, population: 1 })
            .baseBuildTime(100)
            .addBuildingRequirement(BuildingType.WEAVER)
            .addCapacity(ShipCapacityType.Bomb, 40)
            .build(),
    );

    // Harpie
    logic.registerShip(
        builder
            .new(Race.RACE0, ShipType.HARPIE)
            .power(0)
            .life(30)
            .armor(1)
            .speed(200)
            .range(300)
            .cost({ material: 60, ether: 0, population: 1 })
            .baseBuildTime(50)
            .addBuildingRequirement(BuildingType.WORKSHOP)
            .addBuildingRequirement(BuildingType.BARRACKS)
            .addCapacity(ShipCapacityType.Raid, 15)
            .build(),
    );

    // Mire
    logic.registerShip(
        builder
            .new(Race.RACE0, ShipType.MIRE)
            .power(30)
            .life(90)
            .armor(0)
            .speed(100)
            .range(400)
            .cost({ material: 150, ether: 80, population: 3 })
            .baseBuildTime(130)
            .addBuildingRequirement(BuildingType.WEAVER)
            .build(),
    );

    // Condor
    logic.registerShip(
        builder
            .new(Race.RACE0, ShipType.CONDOR)
            .power(10)
            .life(40)
            .armor(4)
            .speed(200)
            .range(400)
            .cost({ material: 110, ether: 15, population: 1 })
            .baseBuildTime(90)
            .addBuildingRequirement(BuildingType.FACTORY)
            .addBuildingRequirement(BuildingType.BARRACKS)
            .addCapacity(ShipCapacityType.Raid, 20)
            .build(),
    );

    // Atlas
    logic.registerShip(
        builder
            .new(Race.RACE0, ShipType.ATLAS)
            .power(10)
            .life(150)
            .armor(0)
            .speed(100)
            .range(400)
            .cost({ material: 220, ether: 160, population: 3 })
            .baseBuildTime(260)
            .addBuildingRequirement(BuildingType.FACTORY)
            .addBuildingRequirement(BuildingType.WEAVER)
            .addCapacity(ShipCapacityType.Multi, 10)
            .build(),
    );

    // Ghost
    logic.registerShip(
        builder
            .new(Race.RACE0, ShipType.GHOST)
            .power(20)
            .life(20)
            .armor(1)
            .speed(300)
            .range(600)
            .cost({ material: 50, ether: 50, population: 1 })
            .baseBuildTime(70)
            .addBuildingRequirement(BuildingType.FACTORY)
            .addCapacity(ShipCapacityType.Init)
            .addCapacity(ShipCapacityType.Stealth)
            // TODO
            // .addTechnoRequirement(TechnoTypes.ETHEREAL_PROPULSION)
            .build(),
    );

    // Gaia
    logic.registerShip(
        builder
            .new(Race.RACE0, ShipType.GAIA)
            .power(35)
            .life(400)
            .armor(4)
            .speed(100)
            .range(400)
            .cost({ material: 500, ether: 200, population: 5 })
            .baseBuildTime(400)
            .addBuildingRequirement(BuildingType.FACTORY)
            .addBuildingRequirement(BuildingType.UNIVERSITY)
            .addCapacity(ShipCapacityType.Multi, 4)
            // TODO
            // .addTechnoRequirement(TechnoTypes.CUBIC_FUSION)
            .build(),
    );

    /*************************************************************
     * RACE1 Ships
     *************************************************************/
    // TODO
}
