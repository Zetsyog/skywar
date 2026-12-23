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

    it("shows units against the unit limit, and the income per cycle", () => {
        renderWithGame(<Overlay />);
        expect(document.getElementById("units-indicator")).toHaveTextContent("Units 3/20");
        expect(document.getElementById("units-indicator")).not.toHaveClass("full");
        expect(document.getElementById("income-indicator")).toHaveTextContent("Income +7 / +1");
        expect(document.getElementById("income-indicator")).toHaveAttribute(
            "title",
            "Income per cycle: 7 material, 1 ether",
        );
    });

    it("marks the unit limit when it is reached", () => {
        const full = { ...gameInfo().attributes.playerResources, units: 20, maxUnits: 20 };
        renderWithGame(<Overlay />, { gameInfo: gameInfo({ playerResources: full }) });
        expect(document.getElementById("units-indicator")).toHaveClass("full");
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
