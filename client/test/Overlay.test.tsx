import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameStatus } from "@skywar/common";
import { Overlay } from "../src/components/Overlay.tsx";
import { remote } from "../src/remote.ts";
import { gameInfo, PLAYER } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

const digits = (id: string) => document.getElementById(id)?.textContent;
const resources = (material: number, ether: number) => ({
    ...gameInfo().attributes.playerResources,
    material,
    ether,
});

describe("Overlay", () => {
    it("shows the player's resources on four digits", () => {
        renderWithGame(<Overlay />, { gameInfo: gameInfo({ playerResources: resources(120, 7.9) }) });
        expect(digits("materials-indicator")).toBe("0120");
        expect(digits("ether-indicator")).toBe("0007");
    });

    it("keeps the last four digits of large amounts", () => {
        renderWithGame(<Overlay />, { gameInfo: gameInfo({ playerResources: resources(12345, 0) }) });
        expect(digits("materials-indicator")).toBe("2345");
    });

    it("shows units against the unit limit", () => {
        renderWithGame(<Overlay />);
        expect(document.getElementById("units-indicator")).toHaveTextContent(/^3\/20$/);
        expect(document.getElementById("units-indicator")).not.toHaveClass("full");
    });

    it("gives the income per cycle in the hints of the resource counters", async () => {
        renderWithGame(<Overlay />);
        await userEvent.hover(document.getElementById("materials-indicator")!);
        expect(screen.getByRole("tooltip")).toHaveTextContent("Material+7/cycle");
        await userEvent.hover(document.getElementById("ether-indicator")!);
        expect(screen.getByRole("tooltip")).toHaveTextContent("Ether+1/cycle");
    });

    it("marks the unit limit when it is reached", () => {
        const full = { ...gameInfo().attributes.playerResources, units: 20, maxUnits: 20 };
        renderWithGame(<Overlay />, { gameInfo: gameInfo({ playerResources: full }) });
        expect(document.getElementById("units-indicator")).toHaveClass("full");
    });

    it("moves the cycle slider as the cycle runs, and gives the time left in its hint", async () => {
        vi.spyOn(Date, "now").mockReturnValue(1_000_000 + 7_500);
        renderWithGame(<Overlay />, { gameInfo: gameInfo({ startTime: 1_000_000, tickDuration: 5, cycleTicks: 2 }) });
        const slider = screen.getByRole("progressbar", { name: "Cycle" });
        expect(slider).toHaveAttribute("aria-valuenow", "75");
        await userEvent.hover(slider);
        expect(screen.getByRole("tooltip")).toHaveTextContent("Time left before the next cycle0h 0m 2s");
        vi.restoreAllMocks();
    });

    it("highlights the current screen", () => {
        renderWithGame(<Overlay />, { currentScreen: "isle" });
        expect(screen.getByRole("button", { name: "isle" })).toHaveClass("active");
        expect(screen.getByRole("button", { name: "map" })).not.toHaveClass("active");
    });

    it("switches screen from the navigation bar", async () => {
        const { ctx } = renderWithGame(<Overlay />);
        await userEvent.click(screen.getByRole("button", { name: "research" }));
        expect(ctx.setCurrentScreen).toHaveBeenCalledWith("research");
    });
});

describe("Overlay: leaving and the end of the game", () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it("gives up after a confirmation", async () => {
        const giveUp = vi.spyOn(remote, "giveUp").mockResolvedValue();
        vi.stubGlobal("confirm", vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true));
        const { ctx } = renderWithGame(<Overlay />);
        await userEvent.click(screen.getByRole("button", { name: "Settings" }));
        await userEvent.click(screen.getByRole("button", { name: "Give up" }));
        expect(giveUp).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole("button", { name: "Give up" }));
        expect(giveUp).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => {
            expect(ctx.refreshGame).toHaveBeenCalled();
        });
    });

    it("tells who won once the game is over, without the give up button", async () => {
        const bob = { ...PLAYER, id: 1, name: "Bob", frags: 2 };
        renderWithGame(<Overlay />, {
            gameInfo: gameInfo({ status: GameStatus.END, players: [PLAYER, bob], ranking: [1, 0], currentTime: 9 }),
        });
        const popup = screen.getByRole("alertdialog", { name: "The game is over" });
        expect(popup).toHaveTextContent("Bob wins the game. Leave the game and see the results?");
        await userEvent.click(screen.getByRole("button", { name: "Stay" }));
        await userEvent.click(screen.getByRole("button", { name: "Settings" }));
        expect(screen.queryByRole("button", { name: "Give up" })).toBeNull();
    });

    it("names no winner of a game cancelled before it started", () => {
        renderWithGame(<Overlay />, { gameInfo: gameInfo({ status: GameStatus.END, ranking: [0], currentTime: 0 }) });
        expect(screen.getByRole("alertdialog")).not.toHaveTextContent("wins");
    });

    it("keeps the cycle slider still while the game waits for its players", () => {
        vi.spyOn(Date, "now").mockReturnValue(1_000_000 + 7_500);
        renderWithGame(<Overlay />, {
            gameInfo: gameInfo({ status: GameStatus.WAIT, startTime: 1_000_000, tickDuration: 5, cycleTicks: 2 }),
        });
        expect(screen.getByRole("progressbar", { name: "Cycle" })).toHaveAttribute("aria-valuenow", "0");
    });
});
