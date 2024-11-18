import { Unit, BuildingCategory, BuildingType, ConstructionOrder, Cost, Fleet, Race, ShipType, Tile, Construction, PlayerStatus } from "Common/Data";
import { BuildingLogic, BuildingLogicBuilder, IslandModifier } from "./BuildingLogic";
import { ShipLogic, ShipLogicBuilder } from "./ShipLogic";
import Player from "./Player";
import Island from "./Island";
import { BuildingProduction, ShipProduction } from "./Production";
import winston from "winston";
import { Game } from "./Game";

const logger = winston.loggers.get("skywar").child({ moduleName: "GameLogic" });

export class GameConfig {
    TICK_DURATION: number = 60; // in seconds

    TIME_FACTOR = 1;
    BUILDING_BTIME_RATIO = 1.0;
    SHIP_BTIME_RATIO = 1.0;
    TRAVEL_TIME_RATIO = 1.0;
    SEARCH_TIME_RATIO = 1.0;
    POPULATION_GROW_TIME_RATIO = 1.0;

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
    nextUnitId = 0;
    config: GameConfig;
    buildings: { [key: string]: BuildingLogic } = {};
    ships: { [key: string]: ShipLogic } = {};


    constructor(config: GameConfig = new GameConfig()) {
        this.config = config;
    }


    buildingRequirementsMet(island: Island, logic: BuildingLogic): boolean {
        for (let req of logic.buildingRequirements) {
            if (!island.hasBuilding(req)) {
                return false;
            }
        }
        return true;
    }

    shipRequirementsMet(island: Island, logic: ShipLogic): boolean {
        for (let building of logic.buildingRequirements) {
            if (!island.hasBuilding(building)) {
                return false;
            }
        }
        return true;
    }

    canConstructBuilding(player: Player, island: Island, type: BuildingType, x: number, y: number): boolean {
        let logic = this.getBuilding(type as BuildingType);
        if (!logic) {
            logger.warn("building type", type, "does not exist");
            return false;
        }

        // Check if placed on void
        if (island.grid[x][y] == Tile.EMPTY) {
            logger.warn("cannot build", type, "on void");
            return false;
        }
        // more check if big building
        if (logic.size == 2) {
            if (island.grid[x + 1][y - 1] == Tile.EMPTY
                || island.grid[x][y - 1] == Tile.EMPTY
                || island.grid[x + 1][y] == Tile.EMPTY) {

                logger.warn("cannot build", type, "on void");
                return false;
            }
        }

        // Check resources
        if (player.material < logic.cost.material || player.ether < logic.cost.ether || island.population < logic.cost.population) {
            logger.debug("Not enough resources to construct building");
            return false;
        }

        // check if a building does not already exists at this location
        if (island.getBuildingAt(x, y) != null) {
            logger.debug("there is already a building at", x, y);
            return false;
        }
        if (logic.size == 2) {
            if (island.getBuildingAt(x + 1, y - 1) != null
                || island.getBuildingAt(x, y - 1) != null
                || island.getBuildingAt(x + 1, y) != null) {
                logger.debug("there is already a building at", x, y);
                return false;
            }
        }

        // check building requirements
        if (!this.buildingRequirementsMet(island, logic)) {
            logger.debug("Missing buildings to construct ", logic.type);
            return false;
        }

        // check techno requirements
        // TODO

        // check unicity
        if (logic.isUnique && player.hasBuilding(type)) {
            logger.debug("Building", type, "is unique and player already has one");
            return false;
        }

        // check island unicity
        if (logic.isUniquePerIsland && island.hasBuilding(type)) {
            logger.debug("Building", type, "is unique per island and island already has one");
            return false;
        }

        return true;
    }

    canConstructShip(player: Player, island: Island, type: ShipType): boolean {
        let logic = this.getShip(type);
        if (!logic) {
            logger.debug("ship type", type, "does not exist");
            return false;
        }
        // check building requirements
        if (!this.shipRequirementsMet(island, logic)) {
            logger.debug("Missing building to construct ", logic.type);
            return false;
        }

        // check techno rbuildingRequirementsMetequirements
        // TODO

        // check resources
        if (player.material < logic.cost.material || player.ether < logic.cost.ether || island.population < logic.cost.population) {
            logger.debug("Not enough resources to construct ship");
            return false;
        }
        return true;
    }

    getIslandTickResources(player: Player, island: Island): Cost {
        // TODO: compute tick resources with player modificators
        let cost: Cost = { material: 0, ether: 0, population: 0 };
        for (let building of island.placedBuildings) {
            if (building.progress < 1) {
                continue;
            }
            let logic = this.getBuilding(building.type);
            if (logic) {
                cost.material += logic.tickResources.material;
                cost.ether += logic.tickResources.ether;
            }
        }

        return cost;
    }

    // TODO move to game logic
    computeAvailableConstructionsOrder(island: Island) {
        island.availableConstructions = [];

        for (const [key, logic] of Object.entries(this.buildings)) {
            if (this.buildingRequirementsMet(island, logic)) {
                island.availableConstructions.push({
                    type: logic.type,
                    cost: logic.cost,
                    timeCost: logic.baseBuildTime,
                    inQueue: 0
                });
            }
        }

        for (const [key, logic] of Object.entries(this.ships)) {
            if (this.shipRequirementsMet(island, logic)) {
                island.availableConstructions.push({
                    type: logic.type,
                    cost: logic.cost,
                    timeCost: logic.baseBuildTime,
                    inQueue: 0
                });
            }
        }
    }

    /**
     * Add a building to the production queue on the island
     * TODO: return a boolean to indicate if the building was added to the queue
     * @param island 
     * @param type 
     * @param x 
     * @param y 
     * @returns 
     */
    addBuildingToProductionQueue(island: Island, type: BuildingType, x: number, y: number) {
        let logic = this.getBuilding(type);
        if (!logic) {
            logger.warn("building type", type, "does not exist");
            return;
        }

        let cost = logic.cost;
        let timeCost = this.getBuildingBuildTime(island, type);
        let production = new BuildingProduction(type, x, y, timeCost, cost);
        island.yard.push(production);

        logger.debug("add building to production queue %s (%d, %d) duration: %d ticks", type, x, y, timeCost);
    }

    /**
     * Add a ship to the production queue on the island
     * TODO return a boolean to indicate if the ship was added to the queue
     * @param island 
     * @param type 
     * @returns 
     */
    addShipToProductionQueue(island: Island, type: ShipType) {
        let logic = this.getShip(type);
        if (!logic) {
            logger.warn("ship type", type, "does not exist");
            return;
        }
        let cost = logic.cost;
        let timeCost = this.getShipBuildTime(island, type);
        let production = new ShipProduction(type, timeCost, cost);
        island.yard.push(production);
        logger.debug("add ship to production queue %s (duration %d ticks)", type, timeCost);
    }

    startNextProduction(game: Game, island: Island) {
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
        logger.debug("start production of");
        production.start = game.currentTime;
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
                size: logic.size,
                x: production.x,
                y: production.y,
                id: island.placedBuildings.length,
                maxLife: logic.life,
                life: 0,
                progress: 0.01
            });
        }
        if (production instanceof ShipProduction) {
            if (!this.canConstructShip(player, island, production.type)) {
                island.isProducing = false
                return;
            }
        }
        island.isProducing = true;
        island.population -= production.cost.population;
        player.pay(production.cost);
    }

    /**
     * This function computes the production queue of an island
     * If the island is producing something, it updates the progress
     * If the production is finished, it removes it from the queue and starts the next one
     * If the queue is empty, it sets the island as not producing
     * 
     * @param delta 
     * @param island 
     * @returns 
     */
    updateProductionQueue(game: Game, island: Island) {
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
            this.startNextProduction(game, island);
        }

        // update current production
        if (production.start != -1) {
            let progress = Math.max(0.01, (game.currentTime - production.start) / production.duration);
            if (production instanceof BuildingProduction) {
                let building = island.getBuildingAt(production.x, production.y);
                if (building) {
                    building.progress = Math.min(1, progress);
                    building.life = Math.floor(building.maxLife * progress);
                }
            }
            // if production done
            if (progress >= 1) {
                if (production instanceof ShipProduction) {
                    this.addShipToIsland(island, production.type);
                }
                queue.shift();
                island.isProducing = false;
                island.dirty = true;
            }
        }

    }

    computeModificators(island: Island) {
        let total = {
            food: 0, attack: 0, defense: 0, view: 0
        };
        for (let building of island.placedBuildings) {
            if (building.progress < 1) {
                continue;
            }
            let logic = this.getBuilding(building.type);
            for (let mod of logic.islandModificators) {
                if (mod.food)
                    total.food += mod.food;
                if (mod.attack)
                    total.attack += mod.attack;
                if (mod.defense)
                    total.defense += mod.defense;
                if (mod.view)
                    total.view += mod.view;
            }
        }
        island.food = total.food;
        island.attack = total.attack;
        island.defense = total.defense;
        island.view = total.view;
    }

    produceResources(player: Player, island: Island) {
        // material and ether production
        let tickResources = this.getIslandTickResources(player, island);
        player.material = Math.min(player.material + tickResources.material, this.config.MAX_RESOURCE);
        player.ether = Math.min(player.ether + tickResources.ether, this.config.MAX_RESOURCE);

        // population growth
        let populationGrowTime = this.getPopulationGrowTime(island.food, island.population);
        logger.debug("population grow time %d ticks", populationGrowTime);
        if (Date.now() - island.lastPopulationGain > populationGrowTime) {
            island.population += 1;
            island.lastPopulationGain = Date.now();
            logger.debug("population grow, next in %d ticks", populationGrowTime);
        }
    }

    /**
     * Compute the build time of a building on an island
     * @param island 
     * @param type 
     * @returns the build time in ???
     */
    getBuildingBuildTime(island: Island, type: BuildingType): number {
        let logic = this.getBuilding(type);
        if (!logic) {
            logger.warn("building type", type, "does not exist");
            return 0;
        }
        let baseTime = logic.baseBuildTime * this.config.TIME_FACTOR * this.config.BUILDING_BTIME_RATIO;
        let bonus = 1.0;
        if (logic.race == Race.RACE0) {
            if (island.hasBuilding(BuildingType.ARCHITECT)) {
                bonus *= 0.7;
            }
        }
        return Math.floor(baseTime * bonus);
    }

    /**
     * Compute the build time of a ship on an island
     * @param island 
     * @param type 
     * @returns the build time in ???
     */
    getShipBuildTime(island: Island, type: ShipType): number {
        let logic = this.getShip(type);
        if (!logic) {
            logger.warn("ship type", type, "does not exist");
            return 0;
        }
        let baseTime = logic.baseBuildTime * this.config.TIME_FACTOR * this.config.SHIP_BTIME_RATIO;
        let bonus = 1.0;
        if (logic.race == Race.RACE0) {
            if (island.hasBuilding(BuildingType.ARCHITECT)) {
                bonus *= 0.8;
            }
            // TODO count number of factories
        }

        return Math.floor(baseTime * bonus);
    }

    /**
     * Return the time it will take for the population to grow for a given amount of food and people
     * @param food 
     * @param people 
     * @returns The time in tick unit
     */
    getPopulationGrowTime(food: number, people: number): number {
        if (people >= food) {
            return 1000000000.0;
        }
        return this.config.TIME_FACTOR * this.config.POPULATION_GROW_TIME_RATIO * Math.floor(240 / Math.min(20, food - people));
    }

    /**
     * Return the time it will take for the population to starve for a given amount of food and people
     * @param food 
     * @param people 
     * @returns The time in tick unit
     */
    getPopulationStarveTime(food: number, people: number): number {
        let limit = food + this.config.FOOD_STARVATION_LIMIT;
        if (people <= limit) {
            return 1000000000.0;
        }
        return this.config.TIME_FACTOR * Math.floor(240 / Math.min(20, people - limit));
    }

    // TODO
    getPopulationBuildBonus(people: number): number {
        if (people == 0) {
            return 1000000000.0;
        }
        let p = Math.max(0.5, people / 2);
        return Math.pow(4 / p, 0.5);
    }


    /**
     * Try to a new ship construction order in the queue
     * Raise an error if the order cannot be added
     * @param game 
     * @param playerId 
     * @param islandId 
     * @param type 
     */
    enqueueShipConstructionOrder(game: Game, playerId: number, islandId: number, type: ShipType) {
        let player = game.getPlayer(playerId);
        let island = game.getIsland(islandId);
        if (!player) {
            throw new Error("Player not found");
        }
        if (!island) {
            throw new Error("Island not found");
        }

        if (!island.owner || island.owner.id != player.id) {
            throw new Error("You must own the island to start construction on it");
        }

        if (!Construction.isShip(type)) {
            throw new Error("Invalid ship type");
        }

        if (!this.canConstructShip(player, island, type as ShipType))
            throw new Error("Cannot build this ship");

        this.addShipToProductionQueue(island, type as ShipType);
        this.updateProductionQueue(game, island);
    }

    enqueueBuildingConstructionOrder(game: Game, playerId: number, islandId: number, type: BuildingType, x: number, y: number) {
        let player = game.getPlayer(playerId);
        let island = game.getIsland(islandId);
        if (!player) {
            throw new Error("Player not found");
        }
        if (!island) {
            throw new Error("Island not found");
        }

        if (island.owner != player) {
            throw new Error("You must own the island to start construction on it");
        }

        // TODO better error handling
        if (!this.canConstructBuilding(player, island, type, x, y))
            throw new Error("Cannot build this building");

        this.addBuildingToProductionQueue(island, type, x, y);
        this.updateProductionQueue(game, island);
    }

    /**
     * Update a given game
     * @param game
     */
    update(game: Game) {
        if (game.currentTime == 0) {
            game.startTime = Date.now();
        }
        for (let island of game.islands) {
            if (island.owner && island.owner.status == PlayerStatus.ALIVE) {
                this.updateProductionQueue(game, island);

                if (island.dirty) {
                    this.computeAvailableConstructionsOrder(island);
                    this.computeModificators(island);
                    island.dirty = false;
                }

                this.produceResources(island.owner, island);

            }
        }
        game.currentTime++;
    }

    /**
     * 
     * @param logic 
     * @returns 
     */
    createUnit(logic: ShipLogic): Unit {
        let ship = new Unit(this.nextUnitId++, logic.type);
        ship.life = logic.life;
        ship.maxLife = logic.life;
        ship.armor = logic.armor
        ship.power = logic.power;
        ship.speed = logic.speed;
        ship.range = logic.range;
        // TODO: capacities ?
        return ship;
    }

    /**
     * Add a ship to a given island
     * @param island 
     * @param type 
     */
    addShipToIsland(island: Island, type: ShipType) {
        let logic = this.getShip(type);
        if (!logic) {
            console.log("ship type", type, "does not exist");
            return;
        }
        if (!island.fleet) {
            island.fleet = new Fleet(island.id);
        }
        island.fleet.units.push(this.createUnit(logic));
    }


    /**
     * @param type 
     * @returns bulding logic for a given type
     */
    getBuilding(type: BuildingType): BuildingLogic {
        return this.buildings[type];
    }

    /**
     * register a building logic
     * @param building 
     */
    registerBuilding(building: BuildingLogic) {
        this.buildings[building.type] = building;
    }


    /**
     * @param type 
     * @returns ship logic for a given type
     */
    getShip(type: ShipType): ShipLogic {
        return this.ships[type];
    }

    /**
     * Register a ship logic
     * @param ship 
     */
    registerShip(ship: ShipLogic) {
        this.ships[ship.type] = ship;
    }





}