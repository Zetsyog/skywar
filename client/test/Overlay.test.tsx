import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Overlay } from "../src/components/Overlay.tsx";
import { gameInfo } from "./fixtures.ts";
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
