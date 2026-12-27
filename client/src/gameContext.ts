import { createContext, useContext } from "react";
import type { GameInfo } from "@skywar/common";
import type { SettingKey, Settings } from "./settings.ts";

export type Screen = "map" | "isle" | "research" | "chat";

export interface GameContextType {
    currentScreen: Screen;
    setCurrentScreen: (screen: Screen) => void;
    islandId: number;
    setIslandId: (islandId: number) => void;
    gameInfo: GameInfo;
    /** Refetch game info now (resources, tick) */
    refreshGame: () => void;
    /** Show a message to the player, e.g. a refused order */
    notify: (message: string) => void;
    /** The player's display settings */
    settings: Settings;
    /** Change one setting, and the ones tied to it; the change is kept in the browser */
    changeSetting: (key: SettingKey, value: boolean) => void;
    /** Grows each time the server pushes that the game changed: screens refetch their views then (the game view
     * itself comes with the push) */
    revision: number;
    /** How often screens poll the server, slower while pushed updates arrive */
    pollIntervalMs: number;
}

export const GameContext = createContext<GameContextType | null>(null);

export function useGame(): GameContextType {
    const ctx = useContext(GameContext);
    if (!ctx) throw new Error("useGame() must be used inside <GameContext>");
    return ctx;
}

/** Poll interval for a game: one tick, but at least one second */
export function tickInterval(gameInfo: GameInfo): number {
    return Math.max(1000, gameInfo.attributes.tickDuration * 1000);
}

/** Poll interval while the server pushes updates: only in case a message is lost */
export const PUSHED_POLL_INTERVAL_MS = 30_000;

/**
 * @returns the fetched game, unless a push already gave a later tick: a fetch may answer after a push that left
 * the server later
 */
export function newer(fetched: GameInfo, current: GameInfo | null): GameInfo {
    return current && current.attributes.currentTime > fetched.attributes.currentTime ? current : fetched;
}
