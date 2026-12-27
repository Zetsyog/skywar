import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameStatus } from "@skywar/common";
import { Overlay } from "../src/components/Overlay.tsx";
import { SettingsPanel } from "../src/components/SettingsPanel.tsx";
import { goToSite, remote } from "../src/remote.ts";
import type * as Remote from "../src/remote.ts";
import { gameInfo, islandInfo, PLAYER } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

// The page plays game 7 of the website, not the dev game
vi.mock("../src/remote.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof Remote>()),
    GAME_ID: 7,
    goToSite: vi.fn(),
}));

afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(goToSite).mockClear();
});

const BOB = { ...PLAYER, id: 1, name: "Bob" };

/** A game of 3 waiting for its players, Tester (the creator) and Bob in it; the islands given are theirs */
const waiting = (attributes: Parameters<typeof gameInfo>[0] = {}) =>
    gameInfo({ status: GameStatus.WAIT, playersMax: 3, players: [PLAYER, BOB], islands: [], ...attributes });

const islandOf = (id: number, owner: typeof PLAYER) =>
    islandInfo({ name: `Island ${id.toString()}`, owner }, id.toString());

describe("a game of the website, before it starts: the settings panel", () => {
    it("has no give up button yet", () => {
        renderWithGame(<SettingsPanel onClose={vi.fn()} />, { gameInfo: waiting() });
        expect(screen.queryByRole("button", { name: "Give up" })).toBeNull();
    });

    it("lets its creator start it once every player has an island", async () => {
        const start = vi.spyOn(remote, "startEarly").mockResolvedValue();
        const { unmount } = renderWithGame(<SettingsPanel onClose={vi.fn()} />, {
            gameInfo: waiting({ islands: [islandOf(0, PLAYER)] }),
        });
        expect(screen.getByRole("button", { name: "Start now" })).toBeDisabled();
        unmount();
        const { ctx } = renderWithGame(<SettingsPanel onClose={vi.fn()} />, {
            gameInfo: waiting({ islands: [islandOf(0, PLAYER), islandOf(1, BOB)] }),
        });
        await userEvent.click(screen.getByRole("button", { name: "Start now" }));
        expect(start).toHaveBeenCalled();
        await vi.waitFor(() => {
            expect(ctx.refreshGame).toHaveBeenCalled();
        });
    });

    it("lets its creator cancel it, then goes back to the website", async () => {
        vi.stubGlobal("confirm", () => true);
        const cancel = vi.spyOn(remote, "cancelGame").mockResolvedValue();
        renderWithGame(<SettingsPanel onClose={vi.fn()} />, { gameInfo: waiting() });
        expect(screen.queryByRole("button", { name: "Leave the game" })).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Cancel the game" }));
        expect(cancel).toHaveBeenCalled();
        await vi.waitFor(() => {
            expect(goToSite).toHaveBeenCalledWith("/");
        });
        vi.unstubAllGlobals();
    });

    it("lets another player leave it", async () => {
        const leave = vi.spyOn(remote, "leaveGame").mockResolvedValue();
        renderWithGame(<SettingsPanel onClose={vi.fn()} />, { gameInfo: waiting({ playerId: BOB.id }) });
        expect(screen.queryByRole("button", { name: "Start now" })).toBeNull();
        await userEvent.click(screen.getByRole("button", { name: "Leave the game" }));
        expect(leave).toHaveBeenCalled();
        await vi.waitFor(() => {
            expect(goToSite).toHaveBeenCalledWith("/");
        });
    });
});

describe("a game of the website, once over", () => {
    it("leads to its results", async () => {
        renderWithGame(<Overlay />, {
            gameInfo: gameInfo({ status: GameStatus.END, players: [PLAYER, BOB], ranking: [1, 0], currentTime: 40 }),
        });
        expect(screen.getByRole("alertdialog")).toHaveTextContent("Bob wins the game.");
        await userEvent.click(screen.getByRole("button", { name: "Results" }));
        expect(goToSite).toHaveBeenCalledWith("/results/7");
    });

    it("lets the player stay, the scrolling text saying the game is over", async () => {
        renderWithGame(<Overlay />, { gameInfo: gameInfo({ status: GameStatus.END, ranking: [0] }) });
        await userEvent.click(screen.getByRole("button", { name: "Stay" }));
        expect(screen.queryByRole("alertdialog")).toBeNull();
        expect(goToSite).not.toHaveBeenCalled();
        expect(screen.getByRole("status", { name: "End of the game" })).toBeInTheDocument();
    });
});
