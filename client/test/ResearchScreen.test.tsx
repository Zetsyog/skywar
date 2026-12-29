import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Technology, type GameInfo } from "@skywar/common";
import { ApiError } from "@skywar/common";
import { insertionAt, phoneColumns, ResearchScreen, slotCell } from "../src/components/ResearchScreen.tsx";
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

/** Fire a drag event on the grid at a point; its rectangle is at 0, 0 and not scaled */
function dragAt(type: "dragenter" | "dragover" | "drop", x: number, y = 38) {
    return fireEvent(
        document.querySelector(".research-grid")!,
        new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }),
    );
}

function bar() {
    return document.querySelector<HTMLElement>(".research-insert");
}

describe("insertionAt", () => {
    it("goes before or after a slot, by the half of it", () => {
        expect(insertionAt(84 + 10, 38, 0, 20)).toEqual({ slot: 1, after: false });
        expect(insertionAt(84 + 38, 38, 0, 20)).toEqual({ slot: 1, after: false });
        expect(insertionAt(84 + 60, 38, 0, 20)).toEqual({ slot: 1, after: true });
    });

    it("is mirrored on the rows that go right to left", () => {
        expect(insertionAt(84 + 10, 84 + 38, 0, 20)).toEqual({ slot: 14, after: true });
        expect(insertionAt(84 + 60, 84 + 38, 0, 20)).toEqual({ slot: 14, after: false });
    });

    it("stays on the row of the pointer at its end", () => {
        expect(insertionAt(7 * 84 + 70, 38, 0, 20)).toEqual({ slot: 7, after: true });
        expect(insertionAt(7 * 84 + 70, 84 + 38, 0, 20)).toEqual({ slot: 8, after: false });
    });

    it("stays in the queue, over a known technology or past the last one", () => {
        expect(insertionAt(10, 38, 3, 20)).toEqual({ slot: 3, after: false });
        expect(insertionAt(7 * 84, 2 * 84 + 38, 3, 20)).toEqual({ slot: 19, after: true });
        expect(insertionAt(-50, 1000, 3, 20)).toEqual({ slot: 16, after: false });
    });
});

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
        fireEvent.dragStart(slots()[2]!);
        dragAt("dragover", 84 + 10);
        dragAt("drop", 84 + 10);
        expect(order).toHaveBeenCalledWith([Technology.VRILLE, Technology.SHIELDS]);
        expect(bar()).toBeNull();
    });

    it("moves a technology later, after the slot whose second half it is dropped on", () => {
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        fireEvent.dragStart(slots()[1]!);
        dragAt("drop", 2 * 84 + 60);
        expect(order).toHaveBeenCalledWith([Technology.VRILLE, Technology.SHIELDS]);
    });

    it("shows a bar between the slots where the technology goes, and parts them", () => {
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        fireEvent.dragStart(slots()[2]!);
        expect(bar()).toBeNull();
        dragAt("dragover", 84 + 10);
        // centred in the gap between the slots 0 and 1, at 80 px
        expect(bar()!.style.left).toBe("78px");
        expect(slots().map((slot) => slot.style.left)).toEqual(["-6px", "6px", "6px"]);
        expect(document.querySelector(".target")).toBeNull();
        fireEvent.dragLeave(document.querySelector(".research-grid")!);
        expect(bar()).toBeNull();
        dragAt("dragover", 84 + 10);
        fireEvent.dragEnd(slots()[2]!);
        expect(bar()).toBeNull();
    });

    it("accepts the drop as soon as the technology enters a slot", () => {
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        // fireEvent gives false once the default is prevented
        expect(dragAt("dragenter", 84 + 10)).toBe(true);
        fireEvent.dragStart(slots()[2]!);
        expect(dragAt("dragenter", 84 + 10)).toBe(false);
        expect(bar()).not.toBeNull();
    });

    it("shows no bar and sends no order where the drop changes nothing", () => {
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        fireEvent.dragStart(slots()[2]!);
        for (const x of [84 + 60, 2 * 84 + 10, 2 * 84 + 60]) {
            dragAt("dragover", x);
            expect(bar()).toBeNull();
        }
        dragAt("drop", 84 + 60);
        expect(order).not.toHaveBeenCalled();
    });

    it("keeps hold of the technology dragged when the head of the queue is researched", () => {
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        const escort = { technology: Technology.ESCORT, progress: 0, counter: { start: -1, end: 359 } };
        const { setGameInfo } = renderWithGame(<ResearchScreen />, {
            gameInfo: withResources({ ...QUEUE, research: [...QUEUE.research!, escort] }),
        });
        fireEvent.dragStart(slots()[3]!);
        setGameInfo(
            withResources({
                technologies: [Technology.PARACHUTE, Technology.SHIELDS],
                research: [QUEUE.research![1]!, escort],
            }),
        );
        expect(slots().map((slot) => slot.classList.contains("dragged"))).toEqual([false, false, false, true]);
        dragAt("dragover", 2 * 84 + 10);
        expect(bar()).not.toBeNull();
        dragAt("drop", 2 * 84 + 10);
        expect(order).toHaveBeenCalledWith([Technology.ESCORT, Technology.VRILLE]);
    });

    it("lets go of the technology dragged once it is researched itself", () => {
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        const { setGameInfo } = renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        fireEvent.dragStart(slots()[1]!);
        dragAt("dragover", 2 * 84 + 60);
        expect(bar()).not.toBeNull();
        setGameInfo(
            withResources({
                technologies: [Technology.PARACHUTE, Technology.SHIELDS],
                research: [QUEUE.research![1]!],
            }),
        );
        expect(bar()).toBeNull();
        expect(document.querySelector(".dragged")).toBeNull();
        dragAt("drop", 2 * 84 + 60);
        expect(order).not.toHaveBeenCalled();
    });

    it("moves a technology dropped on a known one to the head of the queue", () => {
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        fireEvent.dragStart(slots()[2]!);
        dragAt("dragover", 60);
        dragAt("drop", 60);
        expect(order).toHaveBeenCalledWith([Technology.VRILLE, Technology.SHIELDS]);
    });

    it("does not let known technologies be dragged", () => {
        const order = vi.spyOn(remote, "setResearchOrder").mockResolvedValue();
        renderWithGame(<ResearchScreen />, { gameInfo: withResources(QUEUE) });
        const [parachute] = slots();
        expect(parachute!.getAttribute("draggable")).toBeNull();
        fireEvent.dragStart(parachute!);
        dragAt("drop", 2 * 84 + 60);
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
        fireEvent.dragStart(slots()[2]!);
        dragAt("drop", 84 + 10);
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
