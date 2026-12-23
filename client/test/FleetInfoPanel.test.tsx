import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BuildingCategory, ShipType, Technology, type TravelOptions, type UnitInfo } from "@skywar/common";
import { FleetInfoPanel, type FleetPanelMode } from "../src/components/FleetInfoPanel.tsx";
import { unitInfo } from "./fixtures.ts";

const ONE_WAY: TravelOptions = { oneShot: true, autoColonize: false, priorities: [] };
const apicopter = unitInfo(1, ShipType.APICOPTER);
const drakkar = unitInfo(2, ShipType.DRAKKAR, { life: 30 });
const balloon = unitInfo(3, ShipType.BALLOON);

function stationed(overrides: Partial<Extract<FleetPanelMode, { kind: "stationed" }>> = {}) {
    return {
        kind: "stationed" as const,
        islandIsFree: false,
        onSend: vi.fn(),
        onDrop: vi.fn(),
        onScrap: vi.fn(),
        ...overrides,
    };
}

function renderPanel({
    units = [apicopter, drakkar],
    mode = stationed(),
    options = ONE_WAY,
    technologies = [],
    targetPercents = [],
    onOptionsChange = vi.fn(),
    onCycle,
}: {
    units?: UnitInfo[];
    mode?: FleetPanelMode;
    options?: TravelOptions;
    technologies?: Technology[];
    targetPercents?: number[];
    onOptionsChange?: (options: TravelOptions) => void;
    onCycle?: (step: number) => void;
} = {}) {
    render(
        <FleetInfoPanel
            units={units}
            technologies={technologies}
            targetPercents={targetPercents}
            options={options}
            onOptionsChange={onOptionsChange}
            mode={mode}
            onCycle={onCycle}
        />,
    );
    return { mode, onOptionsChange };
}

const shipIcon = (name: string) => screen.getByRole("img", { name }).closest(".ship-icon");
const button = (name: string) => screen.getByRole("button", { name });

/** Answer the confirmation dialogs with these answers, in order */
function stubConfirm(...answers: boolean[]) {
    const confirm = vi.fn<(message?: string) => boolean>();
    for (const answer of answers) confirm.mockReturnValueOnce(answer);
    vi.stubGlobal("confirm", confirm);
    return confirm;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("FleetInfoPanel on an island", () => {
    it("lists every ship with its life", () => {
        renderPanel();
        expect(screen.getByText("20 / 20")).toBeInTheDocument();
        expect(screen.getByText("30 / 60")).toBeInTheDocument();
    });

    it("starts with every ship selected", () => {
        renderPanel();
        expect(shipIcon("apicopter")).toHaveClass("selected");
        expect(shipIcon("drakkar")).toHaveClass("selected");
    });

    it("toggles a ship's selection when it is clicked", async () => {
        renderPanel();
        await userEvent.click(screen.getByRole("img", { name: "drakkar" }));
        expect(shipIcon("drakkar")).not.toHaveClass("selected");
        expect(shipIcon("apicopter")).toHaveClass("selected");

        await userEvent.click(screen.getByRole("img", { name: "drakkar" }));
        expect(shipIcon("drakkar")).toHaveClass("selected");
    });

    it("shows the range and speed of the selected ships", async () => {
        renderPanel();
        expect(screen.getByText("Range 300 · Speed 100")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("img", { name: "drakkar" }));
        expect(screen.getByText("Range 300 · Speed 200")).toBeInTheDocument();
    });

    it("lets a Balloon keep up with the fleet's best range with WINCH", () => {
        renderPanel({ units: [balloon, drakkar], technologies: [Technology.WINCH] });
        expect(screen.getByText("Range 400 · Speed 100")).toBeInTheDocument();
    });

    it("sends the selected ships", async () => {
        const { mode } = renderPanel();
        await userEvent.click(screen.getByRole("img", { name: "apicopter" }));
        await userEvent.click(button("Send"));
        expect(mode.kind === "stationed" && mode.onSend).toHaveBeenCalledWith([2]);
    });

    it("cannot send or scrap when no ship is selected", async () => {
        renderPanel({ units: [apicopter] });
        await userEvent.click(screen.getByRole("img", { name: "apicopter" }));
        expect(button("Send")).toBeDisabled();
        expect(button("Scrap")).toBeDisabled();
    });

    it("scraps the selected ships once confirmed", async () => {
        const confirm = stubConfirm(false, true);
        const onScrap = vi.fn();
        renderPanel({ mode: stationed({ onScrap }) });
        await userEvent.click(button("Scrap"));
        expect(onScrap).not.toHaveBeenCalled();
        await userEvent.click(button("Scrap"));
        expect(confirm).toHaveBeenCalledTimes(2);
        expect(onScrap).toHaveBeenCalledWith([1, 2]);
    });

    it("offers to land only on a free island", () => {
        renderPanel({ units: [balloon] });
        expect(screen.queryByRole("button", { name: "Land" })).not.toBeInTheDocument();
    });

    it("lands the selected colonists once confirmed", async () => {
        stubConfirm(true);
        const onDrop = vi.fn();
        renderPanel({ units: [apicopter, balloon], mode: stationed({ islandIsFree: true, onDrop }) });
        await userEvent.click(button("Land"));
        expect(onDrop).toHaveBeenCalledWith([3]);
    });

    it("cannot land without a colonist selected", () => {
        renderPanel({ units: [apicopter], mode: stationed({ islandIsFree: true }) });
        expect(button("Land")).toBeDisabled();
    });
});

describe("FleetInfoPanel orders", () => {
    it("shows one way as chosen and switches to a continuous attack", async () => {
        const { onOptionsChange } = renderPanel();
        expect(button("One way")).toHaveAttribute("aria-pressed", "true");
        expect(button("Continuous attack")).toHaveAttribute("aria-pressed", "false");
        await userEvent.click(button("Continuous attack"));
        expect(onOptionsChange).toHaveBeenCalledWith({ ...ONE_WAY, oneShot: false });
    });

    it("switches back to one way", async () => {
        const { onOptionsChange } = renderPanel({ options: { ...ONE_WAY, oneShot: false } });
        await userEvent.click(button("One way"));
        expect(onOptionsChange).toHaveBeenCalledWith(ONE_WAY);
    });

    it("offers auto-land only when a colonist is selected", async () => {
        const { onOptionsChange } = renderPanel({ units: [apicopter, balloon] });
        expect(button("Automatic landing")).toBeEnabled();
        await userEvent.click(button("Automatic landing"));
        expect(onOptionsChange).toHaveBeenCalledWith({ ...ONE_WAY, autoColonize: true });

        await userEvent.click(screen.getByRole("img", { name: "balloon" }));
        expect(button("Automatic landing")).toBeDisabled();
    });
});

describe("FleetInfoPanel in flight", () => {
    it("calls the fleet back once confirmed", async () => {
        stubConfirm(true);
        const onCancel = vi.fn();
        renderPanel({ mode: { kind: "travel", canCancel: true, onCancel } });
        expect(screen.getByRole("heading", { name: "Fleet in flight" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Send" })).not.toBeInTheDocument();
        await userEvent.click(button("Back"));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it("cannot call back a fleet that cannot return", () => {
        renderPanel({ mode: { kind: "travel", canCancel: false, onCancel: vi.fn() } });
        expect(button("Back")).toBeDisabled();
    });

    it("keeps every ship of a travel selected", async () => {
        renderPanel({ mode: { kind: "travel", canCancel: true, onCancel: vi.fn() } });
        await userEvent.click(screen.getByRole("img", { name: "drakkar" }));
        expect(shipIcon("drakkar")).toHaveClass("selected");
    });
});

describe("FleetInfoPanel target priorities", () => {
    it("says targets are random while the player has no priority to set", () => {
        renderPanel();
        expect(screen.getByText("Targets: chosen at random")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /Townhall/ })).toBeNull();
    });

    it("adds a category as the next priority, with the chance of its rank", async () => {
        const { onOptionsChange } = renderPanel({ targetPercents: [60] });
        await userEvent.click(screen.getByRole("button", { name: /Townhall/ }));
        expect(onOptionsChange).toHaveBeenCalledWith({ ...ONE_WAY, priorities: [BuildingCategory.MAIN] });
    });

    it("shows the chance of a chosen priority, removes it on a click and adds none past the percents", async () => {
        const options = { ...ONE_WAY, priorities: [BuildingCategory.DEFENSE] };
        const { onOptionsChange } = renderPanel({ targetPercents: [60], options });
        expect(screen.getByRole("button", { name: /Defence/ })).toHaveTextContent("60%");
        await userEvent.click(screen.getByRole("button", { name: /Townhall/ }));
        expect(onOptionsChange).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole("button", { name: /Defence/ }));
        expect(onOptionsChange).toHaveBeenCalledWith({ ...ONE_WAY, priorities: [] });
    });
});

describe("FleetInfoPanel fleet cycle", () => {
    it("shows the previous and next fleet", async () => {
        const onCycle = vi.fn();
        renderPanel({ onCycle });
        await userEvent.click(screen.getByRole("button", { name: "Next fleet" }));
        await userEvent.click(screen.getByRole("button", { name: "Previous fleet" }));
        expect(onCycle.mock.calls).toEqual([[1], [-1]]);
    });

    it("has no cycle buttons without a handler", () => {
        renderPanel();
        expect(screen.queryByRole("button", { name: "Next fleet" })).not.toBeInTheDocument();
    });
});
