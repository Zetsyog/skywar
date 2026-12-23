import type { GameInfo } from "@skywar/common";
import { createContext, useContext } from "react";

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
