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
    /** Grows each time the server pushes that the game changed: screens refetch then */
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

/**
 * @returns a function giving its text back while the in-game help is on, and undefined
 * otherwise: pass the result as a `title`
 */
export function useHelp(): (text: string) => string | undefined {
    const { settings } = useGame();
    return (text) => (settings.inGameHelp ? text : undefined);
}

/** Poll interval for a game: one tick, but at least one second */
export function tickInterval(gameInfo: GameInfo): number {
    return Math.max(1000, gameInfo.attributes.tickDuration * 1000);
}

/** Poll interval while the server pushes updates: only in case a message is lost */
export const PUSHED_POLL_INTERVAL_MS = 30_000;
