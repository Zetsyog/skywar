import type { GameSettings, GameSpeed, MapSize } from "@skywar/common";
import type { GameConfig } from "@skywar/engine";

/** Islands per player of each map size: a world has 2 × MAX_ISLANDS + 1 islands */
const ISLANDS_PER_PLAYER: Record<MapSize, number> = { small: 1, medium: 1.6, large: 2.2 };

/** How much longer than the instance's each speed makes the ticks */
const TICK_FACTOR: Record<GameSpeed, number> = { slow: 2, normal: 1, fast: 0.5 };

/**
 * @returns the config a game created with these settings has over the instance's. A medium map of 5 players has
 * the MAX_ISLANDS of the original's games, 8.
 * @param tickDuration the instance's tick, in seconds
 */
export function settingsConfig(settings: GameSettings, tickDuration: number): Partial<GameConfig> {
    return {
        PLAYERS_MAX: settings.players,
        MAX_ISLANDS: Math.ceil(settings.players * ISLANDS_PER_PLAYER[settings.map]),
        TICK_DURATION: Math.max(1, Math.round(tickDuration * TICK_FACTOR[settings.speed])),
    };
}
