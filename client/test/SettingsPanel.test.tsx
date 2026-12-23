import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Overlay } from "../src/components/Overlay.tsx";
import { SettingsPanel } from "../src/components/SettingsPanel.tsx";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { renderWithGame } from "./renderWithGame.tsx";

describe("SettingsPanel", () => {
    it("shows every setting as a checkbox and changes one", async () => {
        const { ctx } = renderWithGame(<SettingsPanel onClose={vi.fn()} />);
        expect(screen.getByRole("checkbox", { name: "Show the in-game help" })).toBeChecked();
        expect(screen.getByRole("checkbox", { name: "Show the life of the units on the map" })).not.toBeChecked();
        await userEvent.click(screen.getByRole("checkbox", { name: "Show the life of the units on the map" }));
        expect(ctx.changeSetting).toHaveBeenCalledWith("unitLifeOnMap", true);
    });

    it("opens and closes with Esc", async () => {
        renderWithGame(<Overlay />);
        expect(screen.queryByRole("dialog", { name: "Settings" })).not.toBeInTheDocument();
        await userEvent.keyboard("{Escape}");
        expect(screen.getByRole("dialog", { name: "Settings" })).toBeInTheDocument();
        await userEvent.keyboard("{Escape}");
        expect(screen.queryByRole("dialog", { name: "Settings" })).not.toBeInTheDocument();
    });

    it("shows the in-game help only while it is on", () => {
        const { unmount } = renderWithGame(<Overlay />);
        expect(screen.getByRole("button", { name: "map" })).toHaveAttribute("title");
        unmount();
        renderWithGame(<Overlay />, { settings: { ...DEFAULT_SETTINGS, inGameHelp: false } });
        expect(screen.getByRole("button", { name: "map" })).not.toHaveAttribute("title");
    });
});
