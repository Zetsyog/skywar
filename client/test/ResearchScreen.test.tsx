import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Technology, type GameInfo } from "@skywar/common";
import { ApiError } from "@skywar/common";
import { phoneColumns, ResearchScreen, slotCell } from "../src/components/ResearchScreen.tsx";
import { fitFrame } from "../src/frameFit.ts";
import { remote } from "../src/remote.ts";
import { gameInfo } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
});

type Resources = GameInfo["attributes"]["playerResources"];

function withResources(resources: Partial<Resources>) {
    const info = gameInfo();
    return gameInfo({ playerResources: { ...info.attributes.playerResources, ...resources } });
}

const QUEUE: Partial<Resources> = {
    technologies: [Technology.PARACHUTE],
    research: [
        { technology: Technology.SHIELDS, progress: 0.5, counter: { start: 0, end: 360 } },
        { technology: Technology.VRILLE, progress: 0, counter: { start: -1, end: 359 } },
    ],
};

function slots() {
    return [...document.querySelectorAll<HTMLElement>(".research-slot")];
}

describe("slotCell", () => {
    it("lays rows out left to right, then right to left", () => {
        expect(slotCell(0)).toEqual({ row: 0, column: 0 });
        expect(slotCell(7)).toEqual({ row: 0, column: 7 });
        expect(slotCell(8)).toEqual({ row: 1, column: 7 });
        expect(slotCell(15)).toEqual({ row: 1, column: 0 });
        expect(slotCell(16)).toEqual({ row: 2, column: 0 });
    });
});

describe("ResearchScreen", () => {
    it("shows the known technologies, then the queue, as icons only", () => {
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        expect(slots().map((slot) => slot.getAttribute("aria-label"))).toEqual(["Parachute", "Side shields", "Drill"]);
        expect(slots().map((slot) => slot.className)).toEqual([
            "research-slot known",
            "research-slot queued current",
            "research-slot queued",
        ]);
        expect(screen.queryByRole("heading")).toBeNull();
    });

    it("names a technology and says what it does in its hint", async () => {
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        await userEvent.hover(slots()[1]!);
        expect(screen.getByRole("tooltip")).toHaveTextContent(/^Side shields/);
    });

    it("takes the background of the player's race", () => {
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        expect(document.getElementById("research-screen")).toHaveClass("race0");
    });

    it("shows the progress and the time left of the current research only", () => {
        vi.spyOn(Date, "now").mockReturnValue(1_000_000 + 179 * 5 * 1000);
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        const [, current, next] = slots();
        expect(current!.querySelector(".research-time")).toHaveTextContent("0h 15m 0s");
        expect(current!.querySelector<HTMLElement>(".research-progress")!.style.getPropertyValue("--progress")).toBe(
            "180deg",
        );
        expect(next!.querySelector(".research-time")).toBeNull();
    });

    it("reorders the queue by dragging", () => {
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        const [, shields, vrille] = slots();
        fireEvent.dragStart(vrille!);
        fireEvent.dragOver(shields!);
        fireEvent.drop(shields!);
        expect(order).toHaveBeenCalledWith([Technology.VRILLE, Technology.SHIELDS]);
    });

    it("moves a technology dropped on a known one to the head of the queue", () => {
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        const [parachute, , vrille] = slots();
        fireEvent.dragStart(vrille!);
        fireEvent.dragOver(parachute!);
        fireEvent.drop(parachute!);
        expect(order).toHaveBeenCalledWith([Technology.VRILLE, Technology.SHIELDS]);
    });

    it("does not let known technologies be dragged", () => {
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        const [parachute, shields] = slots();
        expect(parachute!.getAttribute("draggable")).toBeNull();
        fireEvent.dragStart(parachute!);
        fireEvent.drop(shields!);
        expect(order).not.toHaveBeenCalled();
    });

    it("switches ESCORT off and on", async () => {
        const enable = vi.spyOn(remote, "enableTechnology").mockResolvedValue();
        const { ctx } = renderWithGame(<ResearchScreen />, {
            gameInfo: withResources({ technologies: [Technology.ESCORT] }),
        });
        await userEvent.click(screen.getByRole("button", { name: "Switch off Escort" }));
        expect(enable).toHaveBeenCalledWith(Technology.ESCORT, false);
        await vi.waitFor(() => {
            expect(ctx.refreshGame).toHaveBeenCalled();
        });
    });

    it("marks a switched off technology", () => {
        renderWithGame(<ResearchScreen />, {
            gameInfo: withResources({
                technologies: [Technology.ESCORT],
                disabledTechnologies: [Technology.ESCORT],
            }),
        });
        const escort = screen.getByRole("button", { name: "Switch on Escort" });
        expect(escort.querySelector(".research-disabled")).not.toBeNull();
    });

    it("saves the order under a name, then loads it in place of the queue", async () => {
        const setOrder = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        const load = screen.getByRole("button", { name: "Load preset" });
        expect(load).toHaveAttribute("aria-disabled", "true");

        await userEvent.click(screen.getByRole("button", { name: "Save preset" }));
        await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Rush{Enter}");
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(load).toHaveAttribute("aria-disabled", "false");

        await userEvent.click(load);
        await userEvent.click(screen.getByRole("button", { name: "Rush" }));
        expect(setOrder).toHaveBeenCalledWith([Technology.SHIELDS, Technology.VRILLE]);
    });

    it("deletes a saved order", async () => {
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        await userEvent.click(screen.getByRole("button", { name: "Save preset" }));
        await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Rush{Enter}");
        await userEvent.click(screen.getByRole("button", { name: "Load preset" }));
        await userEvent.click(screen.getByRole("button", { name: "Delete Rush" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Load preset" })).toHaveAttribute("aria-disabled", "true");
    });

    it("reports a refused order", async () => {
        vi.spyOn(remote, "setResearchOrder").mockRejectedValue(new ApiError(400, "Order refused", "No"));
        const { ctx } = renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        const [, shields, vrille] = slots();
        fireEvent.dragStart(vrille!);
        fireEvent.dragOver(shields!);
        fireEvent.drop(shields!);
        await vi.waitFor(() => {
            expect(ctx.notify).toHaveBeenCalledWith("No");
        });
    });
});

describe("ResearchScreen on a phone", () => {
    function phone(width: number) {
        vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(width);
        vi.stubGlobal("innerHeight", 812);
        fitFrame();
    }

    afterEach(() => {
        vi.unstubAllGlobals();
        fitFrame();
    });

    it("fits as many columns as the window holds", () => {
        expect(phoneColumns(375)).toBe(4);
        expect(phoneColumns(667)).toBe(7);
        expect(phoneColumns(1200)).toBe(8);
        expect(phoneColumns(200)).toBe(3);
        expect(slotCell(4, 4)).toEqual({ row: 1, column: 3 });
    });

    it("opens the card of a tapped technology, with buttons to move it in the queue", async () => {
        phone(375);
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        expect(slots().every((slot) => slot.getAttribute("draggable") !== "true")).toBe(true);
        await userEvent.click(slots()[2]!);
        expect(screen.getByRole("region", { name: "Drill" })).toBeVisible();
        expect(screen.getByRole("button", { name: "Later" })).toBeDisabled();
        await userEvent.click(screen.getByRole("button", { name: "Earlier" }));
        expect(order).toHaveBeenCalledWith([Technology.VRILLE, Technology.SHIELDS]);
    });
});
