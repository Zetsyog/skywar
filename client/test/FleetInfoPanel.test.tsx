import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ShipType, type Fleet } from "@skywar/common";
import { FleetInfoPanel } from "../src/components/FleetInfoPanel.tsx";

const unit = { life: 20, maxLife: 20, power: 5, armor: 0, speed: 200, range: 300 };
const fleet: Fleet = {
    owner_id: 0,
    units: [
        { ...unit, id: 1, type: ShipType.APICOPTER },
        { ...unit, id: 2, type: ShipType.DRAKKAR, life: 30, maxLife: 60 },
    ],
};

const shipIcon = (name: string) => screen.getByRole("img", { name }).closest(".ship-icon");

describe("FleetInfoPanel", () => {
    it("lists every ship with its life", () => {
        render(<FleetInfoPanel fleet={fleet} />);
        expect(screen.getByText("20 / 20")).toBeInTheDocument();
        expect(screen.getByText("30 / 60")).toBeInTheDocument();
    });

    it("starts with every ship selected", () => {
        render(<FleetInfoPanel fleet={fleet} />);
        expect(shipIcon("apicopter")).toHaveClass("selected");
        expect(shipIcon("drakkar")).toHaveClass("selected");
    });

    it("toggles a ship's selection when it is clicked", async () => {
        render(<FleetInfoPanel fleet={fleet} />);
        await userEvent.click(screen.getByRole("img", { name: "drakkar" }));
        expect(shipIcon("drakkar")).not.toHaveClass("selected");
        expect(shipIcon("apicopter")).toHaveClass("selected");

        await userEvent.click(screen.getByRole("img", { name: "drakkar" }));
        expect(shipIcon("drakkar")).toHaveClass("selected");
    });
});
