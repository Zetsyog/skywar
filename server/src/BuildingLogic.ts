import { BuildingCategory, BuildingType, Cost, Race } from "Common/Data";

class BuildingLogicBuilder {

    private building: BuildingLogic;

    constructor() {
        this.building = new BuildingLogic(Race.RACE0, BuildingType.FARM, BuildingCategory.FOOD);
    }

    new(race: Race, type: BuildingType, cat: BuildingCategory): BuildingLogicBuilder {
        this.building = new BuildingLogic(race, type, cat);
        return this;
    }

    unique(isUnique: boolean = true): BuildingLogicBuilder {
        this.building.isUnique = isUnique;
        return this;
    }


    uniquePerIsland(isUniquePerIsland: boolean = true): BuildingLogicBuilder {
        this.building.isUniquePerIsland = isUniquePerIsland;
        return this;
    }

    size(size: number): BuildingLogicBuilder {
        this.building.size = size;
        return this;
    }

    power(power: number): BuildingLogicBuilder {
        this.building.power = power;
        return this;
    }

    armor(armor: number): BuildingLogicBuilder {
        this.building.armor = armor;
        return this;
    }

    life(life: number): BuildingLogicBuilder {
        this.building.life = life;
        return this;
    }

    cost(cost: Cost): BuildingLogicBuilder {
        this.building.cost = cost;
        return this;
    }

    baseBuildTime(baseBuildTime: number): BuildingLogicBuilder {
        this.building.baseBuildTime = baseBuildTime;
        return this;
    }

    addBuildingRequirement(buildingRequirement: BuildingType): BuildingLogicBuilder {
        this.building.buildingRequirements.push(buildingRequirement);
        return this;
    }

    // addTechnologyRequirement(technologyRequirement: TechnoTypes): BuildingLogicBuilder {


    tickResources(tickResources: Cost): BuildingLogicBuilder {
        this.building.tickResources = tickResources;
        return this;
    }

    addIslandModificator(islandModificator: IslandModificator): BuildingLogicBuilder {
        this.building.islandModificators.push(islandModificator);
        return this;
    }


    build(): BuildingLogic {
        return this.building;
    }
}

export interface IslandModificator {
    food: number;
    attack: number;
    defense: number;
    view: number;
}



class BuildingLogic {
    race: Race;
    type: BuildingType
    category: BuildingCategory
    isUnique: boolean = false;
    isUniquePerIsland: boolean = false;
    size = 1;
    power = 0;
    armor = 0;
    life = 100;
    baseBuildTime = 100;
    cost: Cost = { material: 0, ether: 0, population: 0 };
    buildingRequirements: BuildingType[] = [];
    // technologyRequirements: TechnoTypes[] = [];
    tickResources: Cost = { material: 0, ether: 0, population: 0 };
    islandModificators: IslandModificator[] = [];

    constructor(race: Race, type: BuildingType, cat: BuildingCategory) {
        this.race = race;
        this.type = type;
        this.category = cat;
    }



}




export { BuildingLogic, BuildingLogicBuilder };