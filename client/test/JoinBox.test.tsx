import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, GameStatus, Race } from "@skywar/common";
import { JoinBox } from "../src/components/JoinBox.tsx";
import { remote } from "../src/remote.ts";
import { gameInfo } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

afterEach(() => {
    vi.restoreAllMocks();
});

const waiting = gameInfo({ status: GameStatus.WAIT, playersMax: 2, playerId: null });

describe("JoinBox", () => {
    it("joins the dev game with a name", async () => {
        const join = vi.spyOn(remote, "join").mockResolvedValue(1);
        const { ctx } = renderWithGame(<JoinBox />, { gameInfo: waiting });
        expect(screen.getByText("Join the game (1/2)")).toBeInTheDocument();
        await userEvent.type(screen.getByLabelText("Your name"), "Bob");
        await userEvent.click(screen.getByRole("button", { name: "Join" }));
        expect(join).toHaveBeenCalledWith({ name: "Bob", race: Race.RACE0 });
        await vi.waitFor(() => {
            expect(ctx.refreshGame).toHaveBeenCalled();
        });
    });

    it("shows a refused join", async () => {
        vi.spyOn(remote, "join").mockRejectedValue(new ApiError(400, "Order refused", "This name is already taken"));
        const { ctx } = renderWithGame(<JoinBox />, { gameInfo: waiting });
        await userEvent.type(screen.getByLabelText("Your name"), "Tester");
        await userEvent.click(screen.getByRole("button", { name: "Join" }));
        await vi.waitFor(() => {
            expect(ctx.notify).toHaveBeenCalledWith("This name is already taken");
        });
    });
});
