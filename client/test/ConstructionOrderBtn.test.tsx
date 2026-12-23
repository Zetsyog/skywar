import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BuildingType, type ConstructionOrder } from "@skywar/common";
import { ConstructionOrderBtn } from "../src/components/ConstructionOrderBtn.tsx";

const order: ConstructionOrder = {
    type: BuildingType.UNIVERSITY,
    cost: { material: 200, ether: 80, population: 0 },
    timeCost: 200,
    inQueue: 0,
    lacks: [],
};

describe("ConstructionOrderBtn", () => {
    it("shows the construction and its non-zero costs", () => {
        render(<ConstructionOrderBtn img="university.png" order={order} onSelect={vi.fn()} />);
        expect(screen.getByRole("img", { name: "university" })).toHaveAttribute("src", "university.png");
        expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["200", "80"]);
    });

    it("selects the order when clicked", async () => {
        const onSelect = vi.fn();
        render(<ConstructionOrderBtn img="university.png" order={order} onSelect={onSelect} />);
        await userEvent.click(screen.getByRole("img", { name: "university" }));
        expect(onSelect).toHaveBeenCalledWith(order);
    });
});
