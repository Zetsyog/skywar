import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GameStatus } from "@skywar/common";
import { StatusTicker } from "../src/components/StatusTicker.tsx";
import { gameInfo, islandInfo, PLAYER } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

const free = islandInfo({ owner: null }, "0");
const status = () => screen.queryByRole("status")?.getAttribute("aria-label");

describe("StatusTicker", () => {
    it("asks for a start island on the map, then for the townhall's place on a free island", () => {
        const game = gameInfo({ status: GameStatus.WAIT, islands: [free] });
        const { unmount } = renderWithGame(<StatusTicker />, { gameInfo: game, currentScreen: "map" });
        expect(status()).toBe("Choose a start island.");
        unmount();
        renderWithGame(<StatusTicker />, { gameInfo: game, currentScreen: "isle", islandId: 0 });
        expect(status()).toBe("Click where your townhall will stand.");
    });

    it("says the game is paused while it waits for players", () => {
        renderWithGame(<StatusTicker />, {
            gameInfo: gameInfo({ status: GameStatus.WAIT, islands: [islandInfo({ owner: PLAYER })] }),
        });
        expect(status()).toBe("Waiting for new players: game paused.");
    });

    it("says the game is over, and nothing while it runs", () => {
        const { unmount } = renderWithGame(<StatusTicker />, { gameInfo: gameInfo({ status: GameStatus.END }) });
        expect(status()).toBe("End of the game");
        expect(screen.getByRole("status")).toHaveTextContent("end of the game - end of the game");
        unmount();
        renderWithGame(<StatusTicker />);
        expect(screen.queryByRole("status")).toBeNull();
    });
});
