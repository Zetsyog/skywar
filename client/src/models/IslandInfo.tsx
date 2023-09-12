import { DataConstruct, ConstructionOrder } from "Skywar/Data";

export interface IslandInfo {
    name: string;
    population: number;
    food: number;
    attack: number;
    defense: number;

    grid: number[][];

    events: string[];
    availableShips: ConstructionOrder[];
    yard: DataConstruct[]; /* Construction queue */
}