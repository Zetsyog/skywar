import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BuildingType } from "@skywar/common";
import { BuildingPanel } from "../src/components/BuildingPanel.tsx";

function renderPanel(props: Partial<Parameters<typeof BuildingPanel>[0]> = {}) {
    const callbacks = { onDemolish: vi.fn(), onCancel: vi.fn() };
    render(<BuildingPanel type={BuildingType.WEAVER} progress={1} own {...callbacks} {...props} />);
    return callbacks;
}

describe("BuildingPanel", () => {
    it("shows the illustration, name, description and story of a building", () => {
        renderPanel();
        expect(screen.getByRole("img", { name: BuildingType.WEAVER })).toHaveAttribute(
            "src",
            expect.stringMatching(/building\/img3\.jpg$/),
        );
        expect(screen.getByRole("heading", { name: "Weaver" })).toBeInTheDocument();
        expect(screen.getByText(/Allows Drakkars/)).toBeInTheDocument();
        expect(screen.getByText(/Canvas is a traditional material/)).toBeInTheDocument();
    });

    it("destroys only after a confirmation", async () => {
        const { onDemolish } = renderPanel();
        await userEvent.click(screen.getByRole("button", { name: "Destroy" }));
        expect(onDemolish).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole("button", { name: "Keep it" }));
        await userEvent.click(screen.getByRole("button", { name: "Destroy" }));
        await userEvent.click(screen.getByRole("button", { name: "Yes, destroy" }));
        expect(onDemolish).toHaveBeenCalledTimes(1);
    });

    it("never offers to destroy the townhall", () => {
        renderPanel({ type: BuildingType.TOWNHALL });
        expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("offers to cancel a building that is not finished", async () => {
        const { onCancel } = renderPanel({ progress: 0.42 });
        expect(screen.queryByRole("button", { name: "Destroy" })).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(onCancel).toHaveBeenCalled();
    });

    it("shows another player's building without any action", () => {
        renderPanel({ own: false });
        expect(screen.getByRole("heading", { name: "Weaver" })).toBeInTheDocument();
        expect(screen.queryByRole("button")).not.toBeInTheDocument();
        renderPanel({ own: false, progress: 0.5 });
        expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
});
