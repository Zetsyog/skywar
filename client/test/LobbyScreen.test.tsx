import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameStatus, Race } from "@skywar/common";
import { LobbyScreen } from "../src/components/LobbyScreen.tsx";
import { ApiError, remote } from "../src/remote.ts";
import { gameInfo, islandInfo, PLAYER } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

afterEach(() => {
    vi.restoreAllMocks();
});

const waiting = (attributes: Parameters<typeof gameInfo>[0] = {}) =>
    gameInfo({ status: GameStatus.WAIT, playersMax: 2, ...attributes });

describe("LobbyScreen", () => {
    it("joins with a name", async () => {
        const join = vi.spyOn(remote, "join").mockResolvedValue(1);
        const { ctx } = renderWithGame(<LobbyScreen />, { gameInfo: waiting({ playerId: null }) });
        expect(screen.getByText("Players: 1/2")).toBeInTheDocument();
        await userEvent.type(screen.getByLabelText("Your name"), "Bob");
        await userEvent.click(screen.getByRole("button", { name: "Join" }));
        expect(join).toHaveBeenCalledWith({ name: "Bob", race: Race.RACE0 });
        await vi.waitFor(() => {
            expect(ctx.refreshGame).toHaveBeenCalled();
        });
    });

    it("shows a refused join", async () => {
        vi.spyOn(remote, "join").mockRejectedValue(new ApiError(400, "Order refused", "This name is already taken"));
        const { ctx } = renderWithGame(<LobbyScreen />, { gameInfo: waiting({ playerId: null }) });
        await userEvent.type(screen.getByLabelText("Your name"), "Tester");
        await userEvent.click(screen.getByRole("button", { name: "Join" }));
        await vi.waitFor(() => {
            expect(ctx.notify).toHaveBeenCalledWith("This name is already taken");
        });
    });

    it("picks a free island, then the townhall's tile", async () => {
        const settle = vi.spyOn(remote, "settle").mockResolvedValue();
        const free = islandInfo({ name: "Ile Bleue", owner: null }, "4");
        renderWithGame(<LobbyScreen />, { gameInfo: waiting({ islands: [free] }) });
        await userEvent.click(screen.getByRole("button", { name: "Ile Bleue" }));
        // The 3×3 land of the fixture fits a 2×2 townhall anchored on (11, 12)
        await userEvent.click(screen.getByRole("button", { name: "Townhall on 11, 12" }));
        expect(settle).toHaveBeenCalledWith({ islandId: 4, x: 11, y: 12 });
        expect(screen.queryByRole("button", { name: "Townhall on 11, 11" })).toBeNull();
    });

    it("waits for the others once settled", () => {
        renderWithGame(<LobbyScreen />, { gameInfo: waiting({ islands: [islandInfo({ owner: PLAYER })] }) });
        expect(screen.getByText(/Waiting for the other players/)).toBeInTheDocument();
    });

    it("tells someone who did not join that the game has started", () => {
        renderWithGame(<LobbyScreen />, { gameInfo: gameInfo({ playerId: null }) });
        expect(screen.getByText("This game has already started.")).toBeInTheDocument();
    });
});
