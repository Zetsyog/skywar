import type { Cost } from "@skywar/common";
import type { Player } from "./state.ts";

export function canAfford(player: Player, cost: Cost): boolean {
    return player.material >= cost.material && player.ether >= cost.ether;
}

export function pay(player: Player, cost: Cost) {
    player.material -= cost.material;
    player.ether -= cost.ether;
}
