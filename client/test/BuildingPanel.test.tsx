import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BuildingType } from "@skywar/common";
import { BuildingPanel } from "../src/components/BuildingPanel.tsx";

function renderPanel(props: Partial<Parameters<typeof BuildingPanel>[0]> = {}) {
    const callbacks = { onDemolish: vi.fn(), onCancel: vi.fn(), onClose: vi.fn() };
    render(
        <BuildingPanel type={BuildingType.WEAVER} progress={1} life={80} maxLife={100} own {...callbacks} {...props} />,
    );
    return callbacks;
}

describe("BuildingPanel", () => {
    it("shows the name, description and structure of a finished building", () => {
        renderPanel();
        expect(screen.getByRole("heading", { name: "Weaver" })).toBeInTheDocument();
        expect(screen.getByText(/Allows Drakkars/)).toBeInTheDocument();
        expect(screen.getByText("Structure: 80 / 100")).toBeInTheDocument();
    });

    it("demolishes only after a confirmation", async () => {
        const { onDemolish } = renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Demolish" }));
        expect(onDemolish).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole("button", { name: "Keep it" }));
        await userEvent.click(screen.getByRole("button", { name: "Demolish" }));
        await userEvent.click(screen.getByRole("button", { name: "Yes, demolish" }));
        expect(onDemolish).toHaveBeenCalledTimes(1);
    });

    it("never offers to demolish the townhall", () => {
        renderPanel({ type: BuildingType.TOWNHALL });
        expect(screen.queryByRole("button", { name: "Demolish" })).not.toBeInTheDocument();
    });

    it("offers to cancel a building that is not finished", async () => {
        const { onCancel } = renderPanel({ progress: 0.42 });
        expect(screen.getByText("Under construction: 42%")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Demolish" })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Cancel construction" }));
        expect(onCancel).toHaveBeenCalled();
    });

    it("shows another player's building without any action", () => {
        renderPanel({ own: false });
        expect(screen.getByRole("heading", { name: "Weaver" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Demolish" })).not.toBeInTheDocument();
        renderPanel({ own: false, progress: 0.5 });
        expect(screen.queryByRole("button", { name: "Cancel construction" })).not.toBeInTheDocument();
    });

    it("closes", async () => {
        const { onClose } = renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Close" }));
        expect(onClose).toHaveBeenCalled();
    });
});
