import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { BuildingType, Technology, type ConstructionOrder } from "@skywar/common";
import { ConstructionOrderBtn } from "../src/components/ConstructionOrderBtn.tsx";
import { HintLayer } from "../src/components/HintLayer.tsx";

const order: ConstructionOrder = {
    type: BuildingType.UNIVERSITY,
    cost: { material: 200, ether: 80, population: 0 },
    timeCost: 200,
    inQueue: 0,
    lacks: [],
};

describe("ConstructionOrderBtn", () => {
    it("names the construction and says what it does in its hint", async () => {
        const { container } = render(
            <HintLayer>
                <ConstructionOrderBtn img="university.png" order={order} onSelect={vi.fn()} />
            </HintLayer>,
        );
        await userEvent.hover(container.querySelector(".construction-order")!);
        expect(screen.getByRole("tooltip")).toHaveTextContent(/^University/);
        await userEvent.unhover(container.querySelector(".construction-order")!);
        expect(screen.queryByRole("tooltip")).toBeNull();
    });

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

describe("ConstructionOrderBtn when it cannot be ordered", () => {
    const locked: ConstructionOrder = {
        ...order,
        lacks: [
            { kind: "building", building: BuildingType.SCHOOL },
            { kind: "technology", technology: Technology.CANON_POWDER },
            { kind: "resources", missing: { material: 20, ether: 5, population: 0 } },
        ],
    };

    it("is greyed out and says why in its hint", async () => {
        const { container } = render(
            <HintLayer>
                <ConstructionOrderBtn
                    img="university.png"
                    order={locked}
                    extraReasons={["Too far"]}
                    onSelect={vi.fn()}
                />
            </HintLayer>,
        );
        const button = container.querySelector(".construction-order")!;
        expect(button).toHaveClass("unavailable");
        expect(button).toHaveAttribute("aria-disabled", "true");
        await userEvent.hover(button);
        const lacks = [...screen.getByRole("tooltip").querySelectorAll(".hint-lacks li")].map((li) => li.textContent);
        expect(lacks).toEqual([
            "- Needs a School",
            "- Needs the canon powder technology",
            "- Missing 20 material and 5 ether",
            "- Too far",
        ]);
    });

    it("does nothing when clicked", async () => {
        const onSelect = vi.fn();
        render(<ConstructionOrderBtn img="university.png" order={locked} onSelect={onSelect} />);
        await userEvent.click(screen.getByRole("img", { name: "university" }));
        expect(onSelect).not.toHaveBeenCalled();
    });

    it("is unavailable for a reason known only to the client", () => {
        const { container } = render(
            <ConstructionOrderBtn img="university.png" order={order} extraReasons={["Too far"]} onSelect={vi.fn()} />,
        );
        expect(container.querySelector(".construction-order")).toHaveClass("unavailable");
    });
});
