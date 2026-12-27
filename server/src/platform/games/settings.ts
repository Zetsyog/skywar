import type { GameSettings, GameSpeed, MapSize } from "@skywar/common";
import type { GameConfig } from "@skywar/engine";

/** Islands per player of each map size: a world has 2 × MAX_ISLANDS + 1 islands */
const ISLANDS_PER_PLAYER: Record<MapSize, number> = { small: 1, medium: 1.6, large: 2.2 };

/** The tick of each speed, in seconds: normal is the original's; ultra fast is for debugging */
export const TICK_SECONDS: Record<GameSpeed, number> = { normal: 60, fast: 20, ultrafast: 3 };

/**
 * @returns the config a game created with these settings has over the instance's. A medium map of 5 players has
 * the MAX_ISLANDS of the original's games, 8.
 */
export function settingsConfig(settings: GameSettings): Partial<GameConfig> {
    return {
        PLAYERS_MAX: settings.players,
        MAX_ISLANDS: Math.ceil(settings.players * ISLANDS_PER_PLAYER[settings.map]),
        TICK_DURATION: TICK_SECONDS[settings.speed],
    };
}
