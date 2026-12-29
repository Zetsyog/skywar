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
    waits: [],
};

describe("ConstructionOrderBtn", () => {
    it("names the construction and says what it does in its hint", async () => {
        const { container } = render(
            <HintLayer>
                <ConstructionOrderBtn order={order} onSelect={vi.fn()} />
            </HintLayer>,
        );
        await userEvent.hover(container.querySelector(".construction-order")!);
        expect(screen.getByRole("tooltip")).toHaveTextContent(/^University/);
        await userEvent.unhover(container.querySelector(".construction-order")!);
        expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("shows the construction and its non-zero costs", () => {
        render(<ConstructionOrderBtn order={order} onSelect={vi.fn()} />);
        expect(screen.getByRole("img", { name: "university" })).toHaveAttribute(
            "src",
            expect.stringMatching(/assets\/island\/buildings\/university\.png$/),
        );
        expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["200", "80"]);
    });

    it("selects the order when clicked", async () => {
        const onSelect = vi.fn();
        render(<ConstructionOrderBtn order={order} onSelect={onSelect} />);
        await userEvent.click(screen.getByRole("img", { name: "university" }));
        expect(onSelect).toHaveBeenCalledWith(order);
    });
});

describe("ConstructionOrderBtn when it would wait in the yard", () => {
    it("can be ordered, and says what it waits for in its hint", async () => {
        const waiting: ConstructionOrder = {
            ...order,
            waits: [{ kind: "resources", missing: { material: 20, ether: 5, population: 0 } }],
        };
        const onSelect = vi.fn();
        const { container } = render(
            <HintLayer>
                <ConstructionOrderBtn order={waiting} onSelect={onSelect} />
            </HintLayer>,
        );
        const button = container.querySelector(".construction-order")!;
        expect(button).toHaveAttribute("aria-disabled", "false");
        await userEvent.hover(button);
        const hint = screen.getByRole("tooltip");
        expect(hint.querySelector(".hint-waits li")).toHaveTextContent("- Missing 20 material and 5 ether");
        expect(hint.querySelector(".hint-lacks")).toBeNull();
        await userEvent.click(button);
        expect(onSelect).toHaveBeenCalledWith(waiting);
    });
});

describe("ConstructionOrderBtn when it cannot be ordered", () => {
    const locked: ConstructionOrder = {
        ...order,
        lacks: [
            { kind: "building", building: BuildingType.SCHOOL },
            { kind: "technology", technology: Technology.CANON_POWDER },
        ],
        waits: [{ kind: "resources", missing: { material: 20, ether: 5, population: 0 } }],
    };

    it("is drawn as the others, and says why in its hint", async () => {
        const { container } = render(
            <HintLayer>
                <ConstructionOrderBtn order={locked} onSelect={vi.fn()} />
            </HintLayer>,
        );
        const button = container.querySelector(".construction-order")!;
        expect(button).toHaveAttribute("aria-disabled", "true");
        expect(button).not.toHaveClass("unavailable");
        await userEvent.hover(button);
        const lacks = [...screen.getByRole("tooltip").querySelectorAll(".hint-lacks li")].map((li) => li.textContent);
        expect(lacks).toEqual(["- Needs a School", "- Needs the Gunpowder technology"]);
    });

    it("does nothing when clicked", async () => {
        const onSelect = vi.fn();
        render(<ConstructionOrderBtn order={locked} onSelect={onSelect} />);
        await userEvent.click(screen.getByRole("img", { name: "university" }));
        expect(onSelect).not.toHaveBeenCalled();
    });
});
