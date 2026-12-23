import {
    BuildingType,
    Construction,
    Fleet,
    PlayerStatus,
    Race,
    ShipType,
    Tile,
    Unit,
    buildingFootprint,
    tileAt,
    type Cost,
} from "@skywar/common";
import type { BuildingLogic } from "./BuildingLogic.ts";
import type { ShipLogic } from "./ShipLogic.ts";
import type Player from "./Player.ts";
import type Island from "./Island.ts";
import { BuildingProduction, ShipProduction, type Production } from "./Production.ts";
import type { Game } from "./Game.ts";
import { GameRuleError } from "./Network.ts";
import { getLogger } from "./logger.ts";

const logger = getLogger("GameLogic");

/** Used as "never" for durations expressed in ticks */
export const NEVER = 1_000_000_000;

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

/**
 * Game rules. Stateless with respect to games: everything that changes
 * during a game lives on Game, Island or Player.
 */
export class GameLogic {
    config: GameConfig;
    buildings: Partial<Record<BuildingType, BuildingLogic>> = {};
    ships: Partial<Record<ShipType, ShipLogic>> = {};

    constructor(config: GameConfig = new GameConfig()) {
        this.config = config;
    }

    buildingRequirementsMet(island: Island, logic: BuildingLogic | ShipLogic): boolean {
        return logic.buildingRequirements.every((req) => island.hasBuilding(req));
    }

    private buildingSize = (type: BuildingType): number => this.getBuilding(type)?.size ?? 1;

    /**
     * Check every rule for ordering a building: placement and start conditions.
     * @returns null when allowed, otherwise the reason it is refused
     */
    checkBuilding(player: Player, island: Island, type: BuildingType, x: number, y: number): string | null {
        return this.checkBuildingPlacement(player, island, type, x, y) ?? this.checkBuildingStart(player, island, type);
    }

    /**
     * Placement rules, checked when the order is queued. Queued buildings
     * reserve their tiles, so these cannot become false later.
     * @returns null when allowed, otherwise the reason it is refused
     */
    checkBuildingPlacement(player: Player, island: Island, type: BuildingType, x: number, y: number): string | null {
        const logic = this.getBuilding(type);
        if (!logic) return `Unknown building type ${type}`;

        const footprint = buildingFootprint(x, y, logic.size);

        // Every covered tile must be land
        if (footprint.some((t) => tileAt(island.grid, t.x, t.y) === Tile.EMPTY)) {
            return "Cannot build on void";
        }

        // Nothing built or queued on the covered tiles
        for (const t of footprint) {
            if (island.getBuildingAt(t.x, t.y) != null) return "There is already a building here";
            if (island.getQueuedBuildingAt(t.x, t.y, this.buildingSize) != null)
                return "A building is already planned here";
        }

        if (logic.isUnique && player.hasOrPlansBuilding(type))
            return "This building is unique and you already have one";

        if (logic.isUniquePerIsland && island.hasOrPlansBuilding(type))
            return "This building is unique per island and this island already has one";

        return null;
    }

    /**
     * Conditions to start building, checked at enqueue and again when the
     * order reaches the head of the queue (resources may have been spent).
     * @returns null when allowed, otherwise the reason it is refused
     */
    checkBuildingStart(player: Player, island: Island, type: BuildingType): string | null {
        const logic = this.getBuilding(type);
        if (!logic) return `Unknown building type ${type}`;
        if (!this.buildingRequirementsMet(island, logic)) return "Missing required buildings";
        // TODO: technology requirements
        if (!player.canAfford(logic.cost)) return "Not enough resources";
        if (island.population < logic.cost.population) return "Not enough population";
        return null;
    }

    canConstructBuilding(player: Player, island: Island, type: BuildingType, x: number, y: number): boolean {
        return this.checkBuilding(player, island, type, x, y) === null;
    }

    /**
     * @returns null when allowed, otherwise the reason it is refused
     */
    checkShip(player: Player, island: Island, type: ShipType): string | null {
        const logic = this.getShip(type);
        if (!logic) return `Unknown ship type ${type}`;
        if (!this.buildingRequirementsMet(island, logic)) return "Missing required buildings";
        // TODO: technology requirements
        if (!player.canAfford(logic.cost)) return "Not enough resources";
        if (island.population < logic.cost.population) return "Not enough population";
        return null;
    }

    canConstructShip(player: Player, island: Island, type: ShipType): boolean {
        return this.checkShip(player, island, type) === null;
    }

    getIslandTickResources(_player: Player, island: Island): Cost {
        // TODO: compute tick resources with player modifiers
        const cost: Cost = { material: 0, ether: 0, population: 0 };
        for (const building of island.placedBuildings) {
            if (building.progress < 1) continue;
            const logic = this.getBuilding(building.type);
            if (logic) {
                cost.material += logic.tickResources.material;
                cost.ether += logic.tickResources.ether;
            }
        }
        return cost;
    }

    computeAvailableConstructionsOrder(island: Island) {
        island.availableConstructions = [];

        for (const logic of [...Object.values(this.buildings), ...Object.values(this.ships)]) {
            if (this.buildingRequirementsMet(island, logic)) {
                island.availableConstructions.push({
                    type: logic.type,
                    cost: logic.cost,
                    timeCost: logic.baseBuildTime,
                    inQueue: island.yard.filter((p) => p.type === logic.type).length,
                });
            }
        }
    }

    /**
     * Try to start the production at the head of the queue.
     * Resources are paid when production starts. If the head item cannot be
     * built yet (not enough resources, requirements lost) it stays queued and
     * is retried on the next tick.
     * @returns whether the production started
     */
    startNextProduction(game: Game, island: Island): boolean {
        const player = island.owner;
        const production = island.yard[0];
        if (!player || !production) {
            island.isProducing = false;
            return false;
        }

        let reason: string | null;
        if (production instanceof BuildingProduction) {
            reason = this.checkBuildingStart(player, island, production.type);
        } else if (production instanceof ShipProduction) {
            reason = this.checkShip(player, island, production.type);
        } else {
            reason = "Unknown production";
        }

        if (reason !== null) {
            logger.debug("island %d: cannot start %s yet: %s", island.id, production.type, reason);
            island.isProducing = false;
            return false;
        }

        if (production instanceof BuildingProduction) {
            const logic = this.getBuilding(production.type);
            if (!logic) return false;
            island.placedBuildings.push({
                type: production.type,
                size: logic.size,
                x: production.x,
                y: production.y,
                id: game.newBuildingId(),
                maxLife: logic.life,
                life: 0,
                progress: 0.01,
            });
        }

        production.start = game.currentTime;
        island.isProducing = true;
        island.population -= production.cost.population;
        player.pay(production.cost);
        logger.debug("island %d: started %s (%d ticks)", island.id, production.type, production.duration);
        return true;
    }

    /**
     * Advance the production queue of an island by one step:
     * start the head item if needed, update its progress, and finish it when done.
     */
    updateProductionQueue(game: Game, island: Island) {
        if (!island.owner) return;

        const production: Production | undefined = island.yard[0];
        if (!production) {
            island.isProducing = false;
            return;
        }

        if (production.start === -1 && !this.startNextProduction(game, island)) {
            return;
        }

        const progress =
            production.duration <= 0 ? 1 : Math.max(0.01, (game.currentTime - production.start) / production.duration);

        if (production instanceof BuildingProduction) {
            const building = island.getBuildingAt(production.x, production.y);
            if (building) {
                building.progress = Math.min(1, progress);
                building.life = Math.floor(building.maxLife * building.progress);
            }
        }

        if (progress >= 1) {
            if (production instanceof ShipProduction) {
                this.addShipToIsland(game, island, production.type);
            }
            island.yard.shift();
            island.isProducing = false;
            island.dirty = true;
        }
    }

    computeModificators(island: Island) {
        const total = { food: 0, attack: 0, defense: 0, view: 0 };
        for (const building of island.placedBuildings) {
            if (building.progress < 1) continue;
            const logic = this.getBuilding(building.type);
            if (!logic) continue;
            for (const mod of logic.islandModificators) {
                total.food += mod.food ?? 0;
                total.attack += mod.attack ?? 0;
                total.defense += mod.defense ?? 0;
                total.view += mod.view ?? 0;
            }
        }
        island.food = total.food;
        island.attack = total.attack;
        island.defense = total.defense;
        island.view = total.view;
    }

    produceResources(game: Game, player: Player, island: Island) {
        // material and ether production
        const tickResources = this.getIslandTickResources(player, island);
        player.material = Math.min(player.material + tickResources.material, this.config.MAX_RESOURCE);
        player.ether = Math.min(player.ether + tickResources.ether, this.config.MAX_RESOURCE);

        // population growth, measured in ticks
        const growTime = this.getPopulationGrowTime(island.food, island.population);
        if (growTime >= NEVER) {
            island.lastPopulationGainTick = game.currentTime;
        } else if (game.currentTime - island.lastPopulationGainTick >= growTime) {
            island.population += 1;
            island.lastPopulationGainTick = game.currentTime;
            logger.debug("island %d: population grows to %d", island.id, island.population);
        }
    }

    /**
     * @returns the build time of a building on an island, in ticks
     */
    getBuildingBuildTime(island: Island, type: BuildingType): number {
        const logic = this.getBuilding(type);
        if (!logic) return 0;
        const baseTime = logic.baseBuildTime * this.config.TIME_FACTOR * this.config.BUILDING_BTIME_RATIO;
        let bonus = 1.0;
        if (logic.race === Race.RACE0 && island.hasBuilding(BuildingType.ARCHITECT)) {
            bonus *= 0.7;
        }
        return Math.max(1, Math.floor(baseTime * bonus));
    }

    /**
     * @returns the build time of a ship on an island, in ticks
     */
    getShipBuildTime(island: Island, type: ShipType): number {
        const logic = this.getShip(type);
        if (!logic) return 0;
        const baseTime = logic.baseBuildTime * this.config.TIME_FACTOR * this.config.SHIP_BTIME_RATIO;
        let bonus = 1.0;
        if (logic.race === Race.RACE0 && island.hasBuilding(BuildingType.ARCHITECT)) {
            bonus *= 0.8;
            // TODO count number of factories
        }
        return Math.max(1, Math.floor(baseTime * bonus));
    }

    /**
     * @returns the time it takes for the population to grow, in ticks
     */
    getPopulationGrowTime(food: number, people: number): number {
        if (people >= food) return NEVER;
        return Math.max(
            1,
            this.config.TIME_FACTOR *
                this.config.POPULATION_GROW_TIME_RATIO *
                Math.floor(240 / Math.min(20, food - people)),
        );
    }

    /**
     * @returns the time it takes for the population to starve, in ticks
     */
    getPopulationStarveTime(food: number, people: number): number {
        const limit = food + this.config.FOOD_STARVATION_LIMIT;
        if (people <= limit) return NEVER;
        return this.config.TIME_FACTOR * Math.floor(240 / Math.min(20, people - limit));
    }

    // TODO
    getPopulationBuildBonus(people: number): number {
        if (people === 0) return NEVER;
        const p = Math.max(0.5, people / 2);
        return Math.pow(4 / p, 0.5);
    }

    private getOwnedIsland(game: Game, playerId: number, islandId: number): { player: Player; island: Island } {
        const player = game.getPlayer(playerId);
        if (!player) throw new GameRuleError("Player not found");
        const island = game.getIsland(islandId);
        if (!island) throw new GameRuleError("Island not found");
        if (island.owner !== player) throw new GameRuleError("You must own the island to start construction on it");
        return { player, island };
    }

    /**
     * Add a ship construction order to the queue.
     * @throws GameRuleError if the order is refused
     */
    enqueueShipConstructionOrder(game: Game, playerId: number, islandId: number, type: ShipType) {
        const { player, island } = this.getOwnedIsland(game, playerId, islandId);
        if (!Construction.isShip(type)) throw new GameRuleError("Invalid ship type");

        const reason = this.checkShip(player, island, type);
        if (reason) throw new GameRuleError(reason);

        const logic = this.getShip(type)!;
        island.yard.push(new ShipProduction(type, this.getShipBuildTime(island, type), logic.cost));
        this.updateProductionQueue(game, island);
    }

    /**
     * Add a building construction order to the queue.
     * @throws GameRuleError if the order is refused
     */
    enqueueBuildingConstructionOrder(
        game: Game,
        playerId: number,
        islandId: number,
        type: BuildingType,
        x: number,
        y: number,
    ) {
        const { player, island } = this.getOwnedIsland(game, playerId, islandId);
        if (!Construction.isBuilding(type)) throw new GameRuleError("Invalid building type");

        const reason = this.checkBuilding(player, island, type, x, y);
        if (reason) throw new GameRuleError(reason);

        const logic = this.getBuilding(type)!;
        island.yard.push(new BuildingProduction(type, x, y, this.getBuildingBuildTime(island, type), logic.cost));
        island.dirty = true;
        this.updateProductionQueue(game, island);
    }

    /**
     * Advance a game by one tick
     */
    update(game: Game) {
        if (game.currentTime === 0) {
            game.startTime = Date.now();
        }
        for (const island of game.islands) {
            if (island.owner && island.owner.status === PlayerStatus.ALIVE) {
                this.updateProductionQueue(game, island);

                if (island.dirty) {
                    this.computeAvailableConstructionsOrder(island);
                    this.computeModificators(island);
                    island.dirty = false;
                }

                this.produceResources(game, island.owner, island);
            }
        }
        game.currentTime++;
    }

    createUnit(game: Game, logic: ShipLogic): Unit {
        const ship = new Unit(game.newUnitId(), logic.type);
        ship.life = logic.life;
        ship.maxLife = logic.life;
        ship.armor = logic.armor;
        ship.power = logic.power;
        ship.speed = logic.speed;
        ship.range = logic.range;
        // TODO: capacities ?
        return ship;
    }

    /**
     * Add a ship to the island's fleet. The fleet belongs to the island owner.
     */
    addShipToIsland(game: Game, island: Island, type: ShipType) {
        const logic = this.getShip(type);
        if (!logic) {
            logger.warn("ship type %s does not exist", type);
            return;
        }
        if (!island.owner) {
            logger.warn("cannot add a ship to unowned island %d", island.id);
            return;
        }
        if (!island.fleet) {
            island.fleet = new Fleet(island.owner.id);
        }
        island.fleet.units.push(this.createUnit(game, logic));
    }

    getBuilding(type: BuildingType): BuildingLogic | undefined {
        return this.buildings[type];
    }

    registerBuilding(building: BuildingLogic) {
        this.buildings[building.type] = building;
    }

    getShip(type: ShipType): ShipLogic | undefined {
        return this.ships[type];
    }

    registerShip(ship: ShipLogic) {
        this.ships[ship.type] = ship;
    }
}
