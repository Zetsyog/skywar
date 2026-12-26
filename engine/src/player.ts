import { Race, type Cost } from "@skywar/common";
import type { Player } from "./state.ts";

export function canAfford(player: Player, cost: Cost): boolean {
    return player.material >= cost.material && player.ether >= cost.ether;
}

export function pay(player: Player, cost: Cost) {
    player.material -= cost.material;
    player.ether -= cost.ether;
}

/**
 * Give back the resources of a cost. Not capped at MAX_RESOURCE, as the
 * resources were the player's (inferred: `GameUser.addResources` is not in the archive).
 */
export function refund(player: Player, cost: Cost) {
    player.material += cost.material;
    player.ether += cost.ether;
}

/**
 * @returns the power a construction is worth (archive/com/GamePlay.hx costToPower)
 */
export function costToPower(race: Race, cost: Cost): number {
    switch (race) {
        case Race.RACE0:
            return Math.round(cost.material + cost.ether * 2.5);
        case Race.RACE1:
            return Math.round(cost.material * 2 + cost.ether * 2);
    }
}

/**
 * Add a finished construction to the player's power (`GameUser.addPower`)
 */
export function addPower(player: Player, cost: Cost) {
    player.power += costToPower(player.race, cost);
}
