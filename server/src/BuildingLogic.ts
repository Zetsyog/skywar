import { BuildingCategory, BuildingType, Race, type Cost } from "@skywar/common";
import type { GameLogic } from "./GameLogic.ts";
import type { PlayerModifier } from "./Player.ts";

export class BuildingLogicBuilder {
    private building: BuildingLogic;

    constructor() {
        this.building = new BuildingLogic(Race.RACE0, BuildingType.FARM, BuildingCategory.FOOD);
    }

    new(race: Race, type: BuildingType, cat: BuildingCategory): BuildingLogicBuilder {
        this.building = new BuildingLogic(race, type, cat);
        return this;
    }

    unique(isUnique: boolean): BuildingLogicBuilder {
        this.building.isUnique = isUnique;
        return this;
    }

    uniquePerIsland(isUniquePerIsland: boolean): BuildingLogicBuilder {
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

    addIslandModifier(islandModificator: IslandModifier): BuildingLogicBuilder {
        this.building.islandModificators.push(islandModificator);
        return this;
    }

    addPlayerModificator(playerModificator: PlayerModifier) {
        this.building.playerModificator.push(playerModificator);
        return this;
    }

    build(): BuildingLogic {
        return this.building;
    }
}

export interface IslandModifier {
    food?: number;
    attack?: number;
    defense?: number;
    view?: number;
}

export class BuildingLogic {
    race: Race;
    type: BuildingType;
    category: BuildingCategory;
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
    islandModificators: IslandModifier[] = [];
    playerModificator: PlayerModifier[] = [];

    constructor(race: Race, type: BuildingType, cat: BuildingCategory) {
        this.race = race;
        this.type = type;
        this.category = cat;
    }
}

export function registerOriginalBuildings(logic: GameLogic) {
    const builder = new BuildingLogicBuilder();
    /*****************************************************
     * RACE0 Buildings
     ***************************************************** */
    // TODO: add all buildings
    // Townhall
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.TOWNHALL, BuildingCategory.MAIN)
            .unique(true)
            .size(2)
            .power(0)
            .armor(0)
            .life(300)
            .baseBuildTime(300)
            .cost({ material: 250, ether: 0, population: 0 })
            .tickResources({ material: 7, ether: 0, population: 0 })
            .addIslandModifier({ food: 5, attack: 0, defense: 0, view: 0 })
            .build(),
    );

    // Quarry
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.QUARRY, BuildingCategory.RESOURCE)
            .size(2)
            .cost({ material: 100, ether: 0, population: 0 })
            .tickResources({ material: 4, ether: 0, population: 0 })
            .uniquePerIsland(true)
            .life(200)
            .baseBuildTime(300)
            .build(),
    );

    // Field
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.FIELD, BuildingCategory.FOOD)
            .life(50)
            .baseBuildTime(40)
            .cost({ material: 50, ether: 0, population: 0 })
            .addIslandModifier({ food: 2, attack: 0, defense: 0, view: 0 })
            .size(2)
            .build(),
    );

    // Weaver
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.WEAVER, BuildingCategory.CONSTRUCTION)
            .life(100)
            .baseBuildTime(150)
            .cost({ material: 120, ether: 0, population: 0 })
            .build(),
    );

    // Workshop
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.WORKSHOP, BuildingCategory.CONSTRUCTION)
            .life(100)
            .baseBuildTime(150)
            .cost({ material: 150, ether: 0, population: 0 })
            .build(),
    );

    // Pump
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.PUMP, BuildingCategory.RESOURCE)
            .life(50)
            .baseBuildTime(100)
            .cost({ material: 60, ether: 0, population: 0 })
            .tickResources({ material: 0, ether: 1, population: 0 })
            .build(),
    );

    // Battacks
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.BARRACKS, BuildingCategory.DEFENSE)
            .life(100)
            .baseBuildTime(50)
            .cost({ material: 75, ether: 0, population: 0 })
            .addIslandModifier({
                attack: 1,
            })
            .armor(0)
            .build(),
    );

    // Watch Tower
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.WATCH_TOWER, BuildingCategory.SPECIAL)
            .life(50)
            .baseBuildTime(50)
            .cost({ material: 75, ether: 0, population: 0 })
            .uniquePerIsland(true)
            .build(),
    );

    // School
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.SCHOOL, BuildingCategory.TECHNO)
            .life(100)
            .baseBuildTime(100)
            .uniquePerIsland(true)
            .cost({ material: 100, ether: 0, population: 0 })
            // TODO
            .addPlayerModificator({
                uniqueResearchBonus: 0.25,
            })
            .build(),
    );

    // University
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.UNIVERSITY, BuildingCategory.TECHNO)
            .life(200)
            .baseBuildTime(200)
            .cost({ material: 200, ether: 80, population: 0 })
            .addBuildingRequirement(BuildingType.SCHOOL)
            .addBuildingRequirement(BuildingType.WORKSHOP)
            .size(2)
            .uniquePerIsland(true)
            // uniqueSearchBonus(0.40)
            .build(),
    );

    // Laboratory
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.LABORATORY, BuildingCategory.TECHNO)
            .life(50)
            .baseBuildTime(100)
            .cost({
                material: 100,
                ether: 30,
                population: 0,
            })
            .addPlayerModificator({
                researchBonus: 0.1,
            })
            .addBuildingRequirement(BuildingType.WORKSHOP)
            .addBuildingRequirement(BuildingType.UNIVERSITY)
            .build(),
    );

    // Farm
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.FARM, BuildingCategory.FOOD)
            .life(50)
            .baseBuildTime(100)
            .cost({
                material: 150,
                ether: 0,
                population: 0,
            })
            .addBuildingRequirement(BuildingType.WORKSHOP)
            .addBuildingRequirement(BuildingType.FIELD)
            .addIslandModifier({
                food: 3,
            })
            .build(),
    );

    // Windmill
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.WINDMILL, BuildingCategory.FOOD)
            .life(100)
            .baseBuildTime(100)
            .cost({
                material: 100,
                ether: 0,
                population: 0,
            })
            .uniquePerIsland(true)
            .addBuildingRequirement(BuildingType.WEAVER)
            .build(),
    );

    // Canon
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.CANON, BuildingCategory.DEFENSE)
            .life(100)
            .baseBuildTime(50)
            .power(20)
            .cost({
                material: 60,
                ether: 0,
                population: 0,
            })
            // .addTechnoRequirement(TechnoType.CANON_POWDER)
            .build(),
    );

    // Firestation
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.FIRE_STATION, BuildingCategory.SPECIAL)
            .life(100)
            .baseBuildTime(100)
            .cost({
                material: 75,
                ether: 15,
                population: 0,
            })
            .addBuildingRequirement(BuildingType.WORKSHOP)
            .build(),
    );

    // Factory
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.FACTORY, BuildingCategory.DEFENSE)
            .life(200)
            .baseBuildTime(300)
            .cost({
                material: 450,
                ether: 200,
                population: 0,
            })
            .addBuildingRequirement(BuildingType.WORKSHOP)
            .size(2)
            .build(),
    );

    // Yeller
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.YELLER, BuildingCategory.DEFENSE)
            .life(100)
            .baseBuildTime(100)
            .power(35)
            .cost({
                material: 120,
                ether: 40,
                population: 0,
            })
            .addBuildingRequirement(BuildingType.FACTORY)
            .build(),
    );

    // Archimortar
    // TODO

    // Bunker
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.BUNKER, BuildingCategory.DEFENSE)
            .life(100)
            .baseBuildTime(100)
            .armor(5)
            .addIslandModifier({
                defense: 3,
            })
            .cost({
                material: 100,
                ether: 0,
                population: 0,
            })
            .addBuildingRequirement(BuildingType.FOUNDRY)
            .build(),
    );

    // Architect
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.ARCHITECT, BuildingCategory.SPECIAL)
            .baseBuildTime(100)
            .life(100)
            .cost({
                material: 100,
                ether: 0,
                population: 0,
            })
            .uniquePerIsland(true)
            .addBuildingRequirement(BuildingType.SCHOOL)
            .build(),
    );

    // Fort
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.FORT, BuildingCategory.DEFENSE)
            .life(300)
            .armor(2)
            .power(60)
            .baseBuildTime(100)
            .cost({ material: 200, ether: 0, population: 0 })
            .addIslandModifier({
                defense: 4,
            })
            // .addTechnoRequirement(Techno.CANON_POWDER)
            .size(2)
            .build(),
    );

    // Foundry
    logic.registerBuilding(
        builder
            .new(Race.RACE0, BuildingType.FOUNDRY, BuildingCategory.RESOURCE)
            .life(100)
            .baseBuildTime(100)
            .cost({
                material: 60,
                ether: 60,
                population: 0,
            })
            .tickResources({
                material: 2,
                ether: 0,
                population: 0,
            })
            .addBuildingRequirement(BuildingType.WORKSHOP)
            .addBuildingRequirement(BuildingType.QUARRY)
            .build(),
    );

    // TODO: Race1
    // Temple
    // Fountain
    // Corn
    // Menhir
    // Hut
    // Sculptor
    // Gardener
    // Hot Spring
    // Dojo
    // Golem
    // Mine
    // Cauldron
    // Stone forge
    // Shrine
    // Flowers
    // PurificationTank
}
