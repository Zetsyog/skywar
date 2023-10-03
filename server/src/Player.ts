import { BuildingType, Cost, PlayerStatus, Race } from "Common/Data";
import Island from "./Island";
import { Socket } from "socket.io";

/**
 * Player profile contains non game related information about the player
 * like name, avatar, etc.
 */
export class PlayerProfile {
    name: string;

    constructor(name: string) {
        this.name = name;
    }
}

export interface PlayerModifier {
    uniqueResearchBonus?: number;
    researchBonus?: number;
    maxUnit?: number;
}

export class Player {
    /* Unique identifier for this game */
    id: number;
    profile: PlayerProfile;
    status: PlayerStatus = PlayerStatus.ALIVE;

    /* Game related data */
    race: Race;
    material: number = 300;
    ether: number = 50;

    maxUnit: number = 0;
    researchBonus: number = 0;

    ownedIslands: Island[] = [];

    constructor(id: number, race: Race, profile: PlayerProfile) {
        this.id = id;
        this.race = race;
        this.profile = profile;
    }

    hasBuilding(type: BuildingType): boolean {
        for (let island of this.ownedIslands) {
            if (island.hasBuilding(type))
                return true;
        }
        return false;
    }

    pay(cost: Cost) {
        this.material -= cost.material;
        this.ether -= cost.ether;
    }

}

export default Player;