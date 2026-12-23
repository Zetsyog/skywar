import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { vi } from "vitest";
import { HintLayer } from "../src/components/HintLayer.tsx";
import { GameContext, type GameContextType } from "../src/gameContext.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { gameInfo } from "./fixtures.ts";

/** Render inside a GameContext whose callbacks are mocks */
export function renderWithGame(ui: ReactElement, overrides: Partial<GameContextType> = {}) {
    const ctx: GameContextType = {
        currentScreen: "map",
        setCurrentScreen: vi.fn(),
        islandId: 0,
        setIslandId: vi.fn(),
        gameInfo: gameInfo(),
        refreshGame: vi.fn(),
        notify: vi.fn(),
        settings: DEFAULT_SETTINGS,
        changeSetting: vi.fn(),
        revision: 0,
        pollIntervalMs: 5000,
        ...overrides,
    };
    return {
        ctx,
        ...render(
            <GameContext value={ctx}>
                <HintLayer>{ui}</HintLayer>
            </GameContext>,
        ),
    };
}
