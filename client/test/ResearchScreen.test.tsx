import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Technology, type GameInfo } from "@skywar/common";
import { ResearchScreen } from "../src/components/ResearchScreen.tsx";
import { ApiError, remote } from "../src/remote.ts";
import { gameInfo } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

afterEach(() => {
    vi.restoreAllMocks();
});

type Resources = GameInfo["attributes"]["playerResources"];

function withResources(resources: Partial<Resources>) {
    const info = gameInfo();
    return gameInfo({ playerResources: { ...info.attributes.playerResources, ...resources } });
}

const QUEUE: Partial<Resources> = {
    research: [
        { technology: Technology.SHIELDS, progress: 0.5, counter: { start: 0, end: 360 } },
        { technology: Technology.VRILLE, progress: 0, counter: { start: -1, end: 359 } },
    ],
};

describe("ResearchScreen", () => {
    it("lists the technologies of the player's race that are left, fastest first", () => {
        renderWithGame(<ResearchScreen />, { gameInfo: withResources({ technologies: [Technology.PARACHUTE] }) });
        const available = document.querySelector(".available-technologies")!;
        expect(within(available as HTMLElement).queryByText("Parachute")).toBeNull();
        expect(within(available as HTMLElement).queryByText("Dangren heritage")).toBeNull();
        expect(screen.getByText("Nothing is being researched.")).toBeInTheDocument();
        expect(screen.getByText("Research speed ×1.00")).toBeInTheDocument();
    });

    it("adds a technology at the end of the queue", async () => {
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        const { ctx } = renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        await userEvent.click(screen.getByRole("button", { name: "Research Escort" }));
        expect(order).toHaveBeenCalledWith([Technology.SHIELDS, Technology.VRILLE, Technology.ESCORT]);
        await vi.waitFor(() => {
            expect(ctx.refreshGame).toHaveBeenCalled();
        });
    });

    it("shows the queue, moves and removes its items", async () => {
        const swap = vi.spyOn(remote, "swapResearch").mockResolvedValue();
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        expect(document.querySelector(".research-queue li")).toHaveTextContent("50%");
        expect(screen.getAllByRole("button", { name: /up$/ })[0]).toBeDisabled();
        await userEvent.click(screen.getAllByRole("button", { name: /down$/ })[0]!);
        expect(swap).toHaveBeenCalledWith(0, 1);
        await userEvent.click(screen.getAllByRole("button", { name: /^Remove/ })[0]!);
        expect(order).toHaveBeenCalledWith([Technology.VRILLE]);
    });

    it("reorders the queue by dragging", () => {
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        const [first, second] = document.querySelectorAll(".research-queue li");
        fireEvent.dragStart(second!);
        fireEvent.dragOver(first!);
        fireEvent.drop(first!);
        expect(order).toHaveBeenCalledWith([Technology.VRILLE, Technology.SHIELDS]);
    });

    it("switches ESCORT off", async () => {
        const enable = vi.spyOn(remote, "enableTechnology").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources({ technologies: [Technology.ESCORT] }) });
        await userEvent.click(screen.getByRole("checkbox", { name: "Active" }));
        expect(enable).toHaveBeenCalledWith(Technology.ESCORT, false);
    });

    it("saves the queue, loads and deletes a saved order", async () => {
        const save = vi.spyOn(remote, "saveResearchModels").mockResolvedValue();
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        const model = { name: "Old", technologies: [Technology.PARACHUTE, Technology.ESCORT] };
        renderWithGame(<ResearchScreen />, {
            gameInfo: withResources({ ...QUEUE, technologies: [Technology.PARACHUTE], researchModels: [model] }),
        });
        await userEvent.type(screen.getByRole("textbox", { name: "Name of the saved order" }), "New");
        await userEvent.click(screen.getByRole("button", { name: "Save the queue" }));
        expect(save).toHaveBeenCalledWith([model, { name: "New", technologies: [Technology.SHIELDS, Technology.VRILLE] }]);
        await userEvent.click(screen.getByRole("button", { name: "Load" }));
        expect(order).toHaveBeenCalledWith([Technology.ESCORT]);
        await userEvent.click(screen.getByRole("button", { name: "Delete Old" }));
        expect(save).toHaveBeenLastCalledWith([]);
    });

    it("reports a refused order", async () => {
        vi.spyOn(remote, "setResearchOrder").mockRejectedValue(new ApiError(400, "Order refused", "No"));
        const { ctx } = renderWithGame(<ResearchScreen />);
        await userEvent.click(screen.getByRole("button", { name: "Research Escort" }));
        await vi.waitFor(() => {
            expect(ctx.notify).toHaveBeenCalledWith("No");
        });
    });
});
