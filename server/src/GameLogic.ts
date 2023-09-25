import { BuildingCategory, BuildingType, Cost, Race, ShipType, Tile } from "Common/Data";
import { BuildingLogic, BuildingLogicBuilder, IslandModificator } from "./BuildingLogic";
import { ShipLogic, ShipLogicBuilder } from "./ShipLogic";
import Player from "./Player";
import Island from "./Island";
import { BuildingProduction, Production } from "./Production";

export class GameConfig {
    TICK_DURATION: number = 60; // in seconds
    TIME_FACTOR = 45.0 * 1000.0;

    BUILDING_BTIME_RATIO = 1.0;
    SHIP_BTIME_RATIO = 1.0;
    TRAVEL_TIME_RATIO = 1.0;
    SEARCH_TIME_RATIO = 1.0;
    POPULATION_GROW_TIME_RATIO = 0.1;

    START_MATERIAL = 100;
    START_ETHER = 30;

    MAX_UNITS = 99;
    MAX_RESOURCE = 9999;

    FOOD_STARVATION_LIMIT = 2;

    MAX_ISLANDS = 8;
    WORLD_WIDTH = 800;
    WORLD_HEIGHT = 500;
    INTER_BH = 50;


}

export class GameLogic {
    config: GameConfig;
    buildings: { [key: string]: BuildingLogic } = {};
    ships: { [key: string]: ShipLogic } = {};


    constructor(config: GameConfig = new GameConfig()) {
        this.config = config;

        this.defaultBuildings();
        this.defaultShips();
        this.defaultTechnologies();
    }

    defaultBuildings() {
        let builder = new BuildingLogicBuilder();
        /***************************************************** 
         * RACE0 Buildings
         ***************************************************** */
        // TODO: add all buildings
        // Townhall
        this.registerBuilding(
            builder.new(Race.RACE0, BuildingType.TOWNHALL, BuildingCategory.MAIN)
                .unique(true)
                .size(2)
                .power(0)
                .armor(0)
                .life(300)
                .baseBuildTime(300)
                .cost({ material: 250, ether: 0, population: 0 })
                .tickResources({ material: 7, ether: 0, population: 0 })
                .addIslandModificator({ food: 5, attack: 0, defense: 0, view: 0 })
                .build());

        // Quarry
        this.registerBuilding(
            builder.new(Race.RACE0, BuildingType.QUARRY, BuildingCategory.RESOURCE)
                .size(2)
                .cost({ material: 100, ether: 0, population: 0 })
                .tickResources({ material: 4, ether: 0, population: 0 })
                .uniquePerIsland()
                .life(200)
                .baseBuildTime(300)
                .build());

        // Field
        this.registerBuilding(
            builder.new(Race.RACE0, BuildingType.FIELD, BuildingCategory.FOOD)
                .life(50)
                .baseBuildTime(40)
                .cost({ material: 50, ether: 0, population: 0 })
                .addIslandModificator({ food: 2, attack: 0, defense: 0, view: 0 })
                .size(2)
                .build());

        // Weaver
        this.registerBuilding(
            builder.new(Race.RACE0, BuildingType.WEAVER, BuildingCategory.CONSTRUCTION)
                .life(100)
                .baseBuildTime(150)
                .cost({ material: 120, ether: 0, population: 0 })
                .build());

        // Workshop
        this.registerBuilding(
            builder.new(Race.RACE0, BuildingType.WORKSHOP, BuildingCategory.CONSTRUCTION)
                .life(100)
                .baseBuildTime(150)
                .cost({ material: 150, ether: 0, population: 0 })
                .build());

        // Pump
        this.registerBuilding(
            builder.new(Race.RACE0, BuildingType.PUMP, BuildingCategory.RESOURCE)
                .life(50)
                .baseBuildTime(100)
                .cost({ material: 60, ether: 0, population: 0 })
                .tickResources({ material: 0, ether: 1, population: 0 })
                .build());


        // Watch Tower
        this.registerBuilding(
            builder.new(Race.RACE0, BuildingType.WATCH_TOWER, BuildingCategory.SPECIAL)
                .life(50)
                .baseBuildTime(50)
                .cost({ material: 75, ether: 0, population: 0 })
                .uniquePerIsland()
                .build());


        // School
        this.registerBuilding(
            builder.new(Race.RACE0, BuildingType.SCHOOL, BuildingCategory.TECHNO)
                .life(100)
                .baseBuildTime(100)
                .uniquePerIsland()
                .cost({ material: 100, ether: 0, population: 0 })
                // uniqueSearchBonus(0.25)
                .build());

        // University
        this.registerBuilding(
            builder.new(Race.RACE0, BuildingType.UNIVERSITY, BuildingCategory.TECHNO)
                .life(200)
                .baseBuildTime(200)
                .cost({ material: 200, ether: 80, population: 0 })
                .addBuildingRequirement(BuildingType.SCHOOL)
                .addBuildingRequirement(BuildingType.WORKSHOP)
                .size(2)
                .uniquePerIsland()
                // uniqueSearchBonus(0.40)
                .build());



    }

    defaultShips() {
        let builder = new ShipLogicBuilder();
        /***************************************************** 
         * RACE0 Ships
         ***************************************************** */
        // TODO: add all buildings
        this.registerShip(
            builder.new(Race.RACE0, ShipType.APICOPTER)
                .power(5)
                .life(20)
                .armor(0)
                .speed(200)
                .range(300)
                .baseBuildTime(50)
                .cost({ material: 30, ether: 0, population: 1 })
                .addBuildingRequirement(BuildingType.WORKSHOP)
                .build());

        this.registerShip(
            builder.new(Race.RACE0, ShipType.DRAKKAR)
                .power(15)
                .life(60)
                .armor(1)
                .speed(100)
                .range(400)
                .baseBuildTime(160)
                .cost({ material: 90, ether: 0, population: 2 })
                .addBuildingRequirement(BuildingType.WORKSHOP)
                .addBuildingRequirement(BuildingType.WEAVER)
                .build());

    }

    defaultTechnologies() {
    }

    buildingRequirementsMet(island: Island, logic: BuildingLogic): boolean {
        for (let req of logic.buildingRequirements) {
            if (!island.hasBuilding(req)) {
                console.log("Missing building ", req, " to construct ", logic.type);
                return false;
            }
        }
        return true;
    }

    canConstructBuilding(player: Player, island: Island, type: BuildingType, x: number, y: number): boolean {
        let logic = this.getBuilding(type as BuildingType);
        if (!logic) {
            console.log("building type", type, "does not exist");
            return false;
        }

        // Check if placed on void
        if (island.grid[x][y] == Tile.EMPTY) {
            console.log("cannot build", type, "on void");
            return false;
        }
        // more check if big building
        if (logic.size == 2) {
            if (island.grid[x + 1][y - 1] == Tile.EMPTY
                || island.grid[x][y - 1] == Tile.EMPTY
                || island.grid[x + 1][y] == Tile.EMPTY) {

                console.log("cannot build", type, "on void");
                return false;
            }
        }

        // Check resources
        if (player.material < logic.cost.material || player.ether < logic.cost.ether || island.population < logic.cost.population) {
            console.log("Not enough resources to construct building");
            return false;
        }

        // check if a building does not already exists at this location
        if (island.getBuildingAt(x, y) != null) {
            console.log("there is already a building at", x, y);
            return false;
        }
        if (logic.size == 2) {
            if (island.getBuildingAt(x + 1, y - 1) != null
                || island.getBuildingAt(x, y - 1) != null
                || island.getBuildingAt(x + 1, y) != null) {
                console.log("there is already a building at", x, y);
                return false;
            }
        }

        // check building requirements
        if (!this.buildingRequirementsMet(island, logic)) {
            return false;
        }

        // check techno requirements
        // TODO

        // check unicity
        if (logic.isUnique && player.hasBuilding(type)) {
            console.log("Building", type, "is unique and player already has one");
            return false;
        }

        // check island unicity
        if (logic.isUniquePerIsland && island.hasBuilding(type)) {
            console.log("Building", type, "is unique per island and island already has one");
            return false;
        }

        return true;
    }

    getIslandTickResources(player: Player, island: Island): Cost {
        let cost: Cost = { material: 0, ether: 0, population: 0 };
        for (let building of island.placedBuildings) {
            if (building.progress < 1) {
                continue;
            }
            let logic = this.getBuilding(building.type);
            if (logic) {
                cost.material += logic.tickResources.material;
                cost.ether += logic.tickResources.ether;
                cost.population += logic.tickResources.population;
            }
        }


        let populationGrowTime = this.getPopulationGrowTime(island.food, island.population);
        console.log("population grow time", populationGrowTime / 1000, "seconds");
        if (Date.now() - island.lastPopulationGain > populationGrowTime) {
            island.population += 1;
            island.lastPopulationGain = Date.now();
            console.log("population grow, next in", populationGrowTime / 1000, "seconds");
        }

        return cost;
    }

    addBuildingToProductionQueue(island: Island, type: BuildingType, x: number, y: number) {
        let logic = this.getBuilding(type);
        if (!logic) {
            console.log("building type", type, "does not exist");
            return;
        }

        console.log("add building to production queue", type, x, y);

        let cost = logic.cost;
        let timeCost = this.getIslandBuildTime(island, type);
        let production = new BuildingProduction(type, x, y, timeCost, cost);
        island.yard.push(production);
    }

    startNextProduction(island: Island) {
        let player = island.owner;
        if (!player) {
            return;
        }
        let queue = island.yard;
        if (queue.length == 0) {
            island.isProducing = false;
            return;
        }

        // current production is the first element of the queue
        let production = queue[0];
        console.log("start production of");
        production.start = Date.now();
        if (production instanceof BuildingProduction) {
            if (!this.canConstructBuilding(player, island, production.type, production.x, production.y)) {
                island.isProducing = false
                return;
            }
            let logic = this.getBuilding(production.type);
            if (!logic) {
                island.isProducing = false
                return;
            }
            island.placedBuildings.push({
                type: production.type,
                x: production.x,
                y: production.y,
                id: island.placedBuildings.length,
                maxLife: logic.life,
                life: 0,
                progress: 0.01
            });

            island.isProducing = true;
        }
        island.population -= production.cost.population;
        player.pay(production.cost);
    }

    updateProductionQueue(delta: number, island: Island) {
        let player = island.owner;
        if (!player) {
            return;
        }
        let queue = island.yard;
        if (queue.length == 0) {
            island.isProducing = false;
            return;
        }
        // current production is the first element of the queue
        let production = queue[0];

        // If current production has not started yet, start it
        if (production.start == -1) {
            this.startNextProduction(island);
        }

        // update current production
        if (production.start != -1) {
            let progress = Math.max(0.01, (Date.now() - production.start) / production.duration);
            if (production instanceof BuildingProduction) {
                let building = island.getBuildingAt(production.x, production.y);
                if (building) {
                    building.progress = Math.min(1, progress);
                    building.life = Math.floor(building.maxLife * progress);
                }
            }
            if (progress >= 1) {
                queue.shift();
                island.isProducing = false;
                this.startNextProduction(island);
                this.computeAvailableBuildings(island);
            }
        }

    }

    computeModificators(island: Island) {
        let total: IslandModificator = { food: 0, attack: 0, defense: 0, view: 0 };
        for (let building of island.placedBuildings) {
            if (building.progress < 1) {
                continue;
            }
            let logic = this.getBuilding(building.type);
            for (let mod of logic.islandModificators) {
                total.food += mod.food;
                total.attack += mod.attack;
                total.defense += mod.defense;
                total.view += mod.view;
            }
        }
        island.food = total.food;
        island.attack = total.attack;
        island.defense = total.defense;
        island.view = total.view;
    }

    produceResources(player: Player, island: Island) {
        let tickResources = this.getIslandTickResources(player, island);
        player.material = Math.min(player.material + tickResources.material, this.config.MAX_RESOURCE);
        player.ether = Math.min(player.ether + tickResources.ether, this.config.MAX_RESOURCE);
    }

    getIslandBuildTime(island: Island, type: BuildingType): number {
        let logic = this.getBuilding(type);
        if (!logic) {
            console.log("building type", type, "does not exist");
            return 0;
        }
        let baseTime = logic.baseBuildTime;
        if (logic.race == Race.RACE0) {
            let bonus = 1.0;
            if (island.hasBuilding(BuildingType.ARCHITECT)) {
                bonus *= 0.7;
            }
            baseTime *= bonus;
        }
        return Math.floor(baseTime * this.config.TIME_FACTOR * this.config.BUILDING_BTIME_RATIO);
    }

    getPopulationGrowTime(food: number, people: number): number {
        if (people >= food) {
            return 1000000000.0;
        }
        return this.config.TIME_FACTOR * this.config.POPULATION_GROW_TIME_RATIO * Math.floor(240 / Math.min(20, food - people));
    }

    getPopulationStarveTime(food: number, people: number): number {
        let limit = food + this.config.FOOD_STARVATION_LIMIT;
        if (people <= limit) {
            return 1000000000.0;
        }
        return this.config.TIME_FACTOR * Math.floor(240 / Math.min(20, people - limit));
    }

    getPopulationBuildBonus(people: number): number {
        if (people == 0) {
            return 1000000000.0;
        }
        let p = Math.max(0.5, people / 2);
        return Math.pow(4 / p, 0.5);
    }

    computeAvailableBuildings(island: Island) {
        island.availableBuildings = [];
        for (const [key, logic] of Object.entries(this.buildings)) {
            if (this.buildingRequirementsMet(island, logic)) {
                island.availableBuildings.push(logic.type);
            }
        }
    }


    getBuilding(type: BuildingType): BuildingLogic {
        return this.buildings[type];
    }

    registerBuilding(building: BuildingLogic) {
        this.buildings[building.type] = building;
    }


    getShip(type: ShipType): ShipLogic {
        return this.ships[type];
    }

    registerShip(ship: ShipLogic) {
        this.ships[ship.type] = ship;
    }



}