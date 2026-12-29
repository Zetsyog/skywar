import { render } from "@testing-library/react";
import { type ReactElement, type ReactNode, useState } from "react";
import { vi } from "vitest";
import type { ResearchProfiles } from "@skywar/common";
import { HintLayer } from "../src/components/HintLayer.tsx";
import { GameContext, type GameContextType } from "../src/gameContext.ts";
import { withoutProfile, withProfile } from "../src/researchProfiles.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { gameInfo } from "./fixtures.ts";

/** The context, with research profiles kept in memory: saving one shows it, as the account does */
function WithProfiles({ ctx, children }: { ctx: GameContextType; children: ReactNode }) {
    const [profiles, setProfiles] = useState<ResearchProfiles>(ctx.researchProfiles);
    const value: GameContextType = {
        ...ctx,
        researchProfiles: profiles,
        saveResearchProfile: (race, name, technologies) => {
            ctx.saveResearchProfile(race, name, technologies);
            const next = withProfile(profiles, race, name, technologies);
            if (next) setProfiles(next);
            return next !== null;
        },
        deleteResearchProfile: (race, name) => {
            ctx.deleteResearchProfile(race, name);
            setProfiles(withoutProfile(profiles, race, name));
        },
    };
    return <GameContext value={value}>{children}</GameContext>;
}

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
        researchProfiles: {},
        saveResearchProfile: vi.fn(() => true),
        deleteResearchProfile: vi.fn(),
        revision: 0,
        pollIntervalMs: 5000,
        ...overrides,
    };
    const tree = (value: GameContextType, content = ui) => (
        <WithProfiles ctx={value}>
            <HintLayer>{content}</HintLayer>
        </WithProfiles>
    );
    const result = render(tree(ctx));
    return {
        ctx,
        ...result,
        /** Render again with the game as it is later */
        setGameInfo: (info: GameContextType["gameInfo"]) => {
            result.rerender(tree({ ...ctx, gameInfo: info }));
        },
        /** Render another element in the same game, such as the same component with other props */
        setUi: (content: ReactElement) => {
            result.rerender(tree(ctx, content));
        },
    };
}
