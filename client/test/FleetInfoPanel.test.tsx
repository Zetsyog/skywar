import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BuildingCategory, ShipType, type TravelOptions, type UnitInfo } from "@skywar/common";
import { FleetInfoPanel, type FleetPanelMode } from "../src/components/FleetInfoPanel.tsx";
import { useConfirm } from "../src/components/MessageBox.tsx";
import { unitInfo } from "./fixtures.ts";

const ONE_WAY: TravelOptions = { oneShot: true, autoColonize: false, priorities: [] };
const apicopter = unitInfo(1, ShipType.APICOPTER);
const drakkar = unitInfo(2, ShipType.DRAKKAR, { life: 30 });
const balloon = unitInfo(3, ShipType.BALLOON);
const apicopter2 = unitInfo(4, ShipType.APICOPTER);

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

interface PanelOptions {
    units?: UnitInfo[];
    mode?: FleetPanelMode;
    options?: TravelOptions;
    targetPercents?: number[];
    remainingMs?: number;
    onOptionsChange?: (options: TravelOptions) => void;
    onCycle?: (step: number) => void;
    onSelectionChange?: (unitIds: number[]) => void;
}

/** The panel with the message box its orders open, as the map screen shows them */
function Harness(props: Required<Pick<PanelOptions, "units" | "mode" | "options" | "targetPercents">> & PanelOptions) {
    const { ask, box } = useConfirm();
    return (
        <>
            <FleetInfoPanel
                units={props.units}
                targetPercents={props.targetPercents}
                options={props.options}
                onOptionsChange={props.onOptionsChange ?? vi.fn()}
                mode={props.mode}
                onConfirm={ask}
                remainingMs={props.remainingMs}
                onCycle={props.onCycle}
                onSelectionChange={props.onSelectionChange}
            />
            {box}
        </>
    );
}

function renderPanel({
    units = [apicopter, drakkar],
    mode = stationed(),
    options = ONE_WAY,
    targetPercents = [],
    onOptionsChange = vi.fn(),
    ...rest
}: PanelOptions = {}) {
    render(
        <Harness
            units={units}
            mode={mode}
            options={options}
            targetPercents={targetPercents}
            onOptionsChange={onOptionsChange}
            {...rest}
        />,
    );
    return { mode, onOptionsChange };
}

const shipIcon = (name: string) => screen.getAllByRole("img", { name })[0]?.closest(".ship-icon");
const button = (name: string) => screen.getByRole("button", { name });

describe("FleetInfoPanel on an island", () => {
    it("lists every ship with its life", () => {
        renderPanel();
        expect(screen.getByRole("heading", { name: "Fleet" })).toBeInTheDocument();
        expect(screen.getByText("20 / 20")).toBeInTheDocument();
        expect(screen.getByText("30 / 60")).toBeInTheDocument();
    });

    it("starts with every ship selected", () => {
        renderPanel();
        expect(shipIcon("apicopter")).toHaveClass("selected");
        expect(shipIcon("drakkar")).toHaveClass("selected");
    });

    it("toggles a ship's selection when it is clicked, and reports the selection", async () => {
        const onSelectionChange = vi.fn();
        renderPanel({ onSelectionChange });
        expect(onSelectionChange).toHaveBeenLastCalledWith([1, 2]);
        await userEvent.click(screen.getByRole("img", { name: "drakkar" }));
        expect(shipIcon("drakkar")).not.toHaveClass("selected");
        expect(shipIcon("apicopter")).toHaveClass("selected");
        expect(onSelectionChange).toHaveBeenLastCalledWith([1]);

        await userEvent.click(screen.getByRole("img", { name: "drakkar" }));
        expect(shipIcon("drakkar")).toHaveClass("selected");
    });

    it("keeps only the clicked ship with Ctrl, and every ship of its type with Shift", async () => {
        const user = userEvent.setup();
        renderPanel({ units: [apicopter, drakkar, apicopter2] });
        await user.keyboard("{Control>}");
        await user.click(screen.getByRole("img", { name: "drakkar" }));
        await user.keyboard("{/Control}");
        expect(document.querySelectorAll(".ship-icon.selected")).toHaveLength(1);
        expect(shipIcon("drakkar")).toHaveClass("selected");

        await user.keyboard("{Shift>}");
        await user.click(screen.getAllByRole("img", { name: "apicopter" })[0]!);
        await user.keyboard("{/Shift}");
        expect(document.querySelectorAll(".ship-icon.selected")).toHaveLength(2);
        expect(shipIcon("drakkar")).not.toHaveClass("selected");
    });

    it("keeps only the double-clicked ship, whether it was selected or not", async () => {
        const onSelectionChange = vi.fn();
        renderPanel({ units: [apicopter, drakkar, apicopter2], onSelectionChange });
        await userEvent.dblClick(screen.getByRole("img", { name: "drakkar" }));
        expect(onSelectionChange).toHaveBeenLastCalledWith([2]);

        await userEvent.dblClick(screen.getAllByRole("img", { name: "apicopter" })[0]!);
        expect(onSelectionChange).toHaveBeenLastCalledWith([1]);
    });

    it("keeps every ship of the type when double-clicked with Shift", async () => {
        const user = userEvent.setup();
        const onSelectionChange = vi.fn();
        renderPanel({ units: [apicopter, drakkar, apicopter2], onSelectionChange });
        await user.keyboard("{Shift>}");
        await user.dblClick(screen.getAllByRole("img", { name: "apicopter" })[0]!);
        await user.keyboard("{/Shift}");
        expect(onSelectionChange).toHaveBeenLastCalledWith([1, 4]);
    });

    it("shows no range or speed: the map draws the range", () => {
        renderPanel();
        expect(screen.queryByText(/Range/)).not.toBeInTheDocument();
    });

    it("sends the selected ships", async () => {
        const { mode } = renderPanel();
        await userEvent.click(screen.getByRole("img", { name: "apicopter" }));
        await userEvent.click(button("send"));
        expect(mode.kind === "stationed" && mode.onSend).toHaveBeenCalledWith([2]);
    });

    it("cannot send when no ship is selected", async () => {
        renderPanel({ units: [apicopter] });
        await userEvent.click(screen.getByRole("img", { name: "apicopter" }));
        expect(button("send")).toBeDisabled();
    });

    it("has no scrap button: Delete scraps the selected ships once confirmed", async () => {
        const onScrap = vi.fn();
        renderPanel({ mode: stationed({ onScrap }) });
        expect(screen.queryByRole("button", { name: /scrap/i })).not.toBeInTheDocument();

        await userEvent.keyboard("{Delete}");
        expect(screen.getByRole("alertdialog")).toHaveTextContent("Scrap 2 units?");
        await userEvent.click(button("No"));
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
        expect(onScrap).not.toHaveBeenCalled();

        await userEvent.keyboard("{Delete}");
        await userEvent.click(button("Yes"));
        expect(onScrap).toHaveBeenCalledWith([1, 2]);
    });

    it("does not scrap with Delete when no ship is selected", async () => {
        renderPanel({ units: [apicopter] });
        await userEvent.click(screen.getByRole("img", { name: "apicopter" }));
        await userEvent.keyboard("{Delete}");
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("offers to land only on a free island", () => {
        renderPanel({ units: [balloon] });
        expect(screen.queryByRole("button", { name: "land" })).not.toBeInTheDocument();
    });

    it("lands the selected colonists once confirmed", async () => {
        const onDrop = vi.fn();
        renderPanel({ units: [apicopter, balloon], mode: stationed({ islandIsFree: true, onDrop }) });
        await userEvent.click(button("land"));
        await userEvent.click(button("Yes"));
        expect(onDrop).toHaveBeenCalledWith([3]);
    });

    it("offers to land only with a colonist selected", () => {
        renderPanel({ units: [apicopter], mode: stationed({ islandIsFree: true }) });
        expect(screen.queryByRole("button", { name: "land" })).not.toBeInTheDocument();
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
    it("shows the time left and calls the fleet back once confirmed", async () => {
        const onCancel = vi.fn();
        renderPanel({ mode: { kind: "travel", canCancel: true, onCancel }, remainingMs: 33_000 });
        expect(screen.getByText("33s")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "send" })).not.toBeInTheDocument();
        await userEvent.click(button("back"));
        expect(screen.getByRole("alertdialog")).toHaveTextContent("Cancel the move");
        await userEvent.click(button("Yes"));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it("cannot call back a fleet that cannot return", () => {
        renderPanel({ mode: { kind: "travel", canCancel: false, onCancel: vi.fn() } });
        expect(button("back")).toBeDisabled();
    });

    it("keeps every ship of a travel selected", async () => {
        renderPanel({ mode: { kind: "travel", canCancel: true, onCancel: vi.fn() } });
        await userEvent.click(screen.getByRole("img", { name: "drakkar" }));
        expect(shipIcon("drakkar")).toHaveClass("selected");
    });
});

describe("FleetInfoPanel of another player", () => {
    it("shows only the ships and the time left", () => {
        renderPanel({ mode: { kind: "foreign" }, remainingMs: 54_000, onCycle: vi.fn() });
        expect(screen.getByText("54s")).toBeInTheDocument();
        expect(screen.getByText("20 / 20")).toBeInTheDocument();
        expect(screen.queryAllByRole("button")).toHaveLength(0);
        expect(screen.queryByText("Targets")).not.toBeInTheDocument();
    });
});

describe("FleetInfoPanel target priorities", () => {
    it("shows every category, which cannot be chosen while the player has no priority to set", () => {
        renderPanel();
        expect(screen.getByRole("heading", { name: "Targets" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Townhall/ })).toBeDisabled();
        expect(screen.getByRole("button", { name: /Townhall/ })).toHaveTextContent("-");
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
