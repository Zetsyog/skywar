import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BuildingType, ShipType, type ConstructionOrder } from "@skywar/common";
import { IslandInfoPanel } from "../src/components/IslandInfoPanel.tsx";
import { construct, gameInfo, islandInfo } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

const order = (type: ConstructionOrder["type"], material: number): ConstructionOrder => ({
    type,
    cost: { material, ether: 0, population: 0 },
    timeCost: 100,
    inQueue: 0,
    lacks: [],
});

const island = islandInfo({
    name: "Ile du Sucre",
    population: 4,
    food: 9,
    attack: 2,
    defense: 3,
    availableConstructions: [order(BuildingType.WEAVER, 120), order(ShipType.APICOPTER, 30)],
});

function renderPanel(props: Partial<Parameters<typeof IslandInfoPanel>[0]> = {}) {
    const callbacks = { onBuildingSelected: vi.fn(), onShipSelected: vi.fn() };
    const view = renderWithGame(
        <IslandInfoPanel islandInfo={island} showBuildingSelector={false} {...callbacks} {...props} />,
    );
    return { ...view, ...callbacks };
}

describe("IslandInfoPanel", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("shows the island name and stats", () => {
        renderPanel();
        expect(screen.getByRole("heading", { name: "Ile du Sucre" })).toBeInTheDocument();
        expect(document.getElementById("population")).toHaveTextContent("4");
        expect(document.getElementById("food")).toHaveTextContent("9");
        expect(document.getElementById("attack")).toHaveTextContent("2");
        expect(document.getElementById("defense")).toHaveTextContent("3");
    });

    it("offers only ships in the ship tab, and orders the one clicked", async () => {
        const { onShipSelected } = renderPanel();
        await userEvent.click(screen.getByRole("img", { name: "Ships" }));
        expect(screen.queryByRole("img", { name: BuildingType.WEAVER })).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("img", { name: ShipType.APICOPTER }));
        expect(onShipSelected).toHaveBeenCalledWith(ShipType.APICOPTER);
    });

    it("offers only buildings while a tile is selected, and orders the one clicked", async () => {
        const { onBuildingSelected } = renderPanel({ showBuildingSelector: true });
        expect(screen.queryByRole("img", { name: ShipType.APICOPTER })).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("img", { name: BuildingType.WEAVER }));
        expect(onBuildingSelected).toHaveBeenCalledWith(BuildingType.WEAVER);
    });

    it("closes the building selector when another tab is chosen", async () => {
        const { onBuildingSelected } = renderPanel({ showBuildingSelector: true });
        await userEvent.click(screen.getByRole("img", { name: "Ships" }));
        expect(onBuildingSelected).toHaveBeenCalledWith(null);
    });

    it("counts down the time left of a started construction", () => {
        vi.useFakeTimers({ now: 1_000_000 });
        const game = gameInfo({ startTime: 1_000_000, tickDuration: 5 });
        const started = islandInfo({
            yard: [construct(BuildingType.WEAVER, { started: true })], // 30 ticks of 5 s
        });
        renderWithGame(
            <IslandInfoPanel
                islandInfo={started}
                showBuildingSelector={false}
                onBuildingSelected={vi.fn()}
                onShipSelected={vi.fn()}
            />,
            { gameInfo: game },
        );
        expect(screen.getByText("0h 2m 30s")).toBeInTheDocument();

        act(() => {
            vi.advanceTimersByTime(5000);
        });
        expect(screen.getByText("0h 2m 25s")).toBeInTheDocument();
    });

    it("shows the build menu icon of each queued building and ship", () => {
        const queued = islandInfo({
            yard: [
                construct(BuildingType.WEAVER, { started: true }),
                construct(ShipType.APICOPTER, { counter: { start: -1, end: 9 } }),
            ],
        });
        renderPanel({ islandInfo: queued });
        expect(screen.getByRole("img", { name: BuildingType.WEAVER })).toHaveAttribute(
            "src",
            expect.stringMatching(/assets\/building\/weaver\.png$/),
        );
        expect(screen.getByRole("img", { name: ShipType.APICOPTER })).toHaveAttribute(
            "src",
            expect.stringMatching(/assets\/ship\/square\/apicopter\.png$/),
        );
    });

    it("shows the full duration of a construction that has not started", () => {
        const waiting = islandInfo({ yard: [construct(BuildingType.WEAVER, { counter: { start: -1, end: 59 } })] });
        renderPanel({ islandInfo: waiting });
        expect(screen.getByText("0h 5m 0s").closest(".construct")).toHaveClass("waiting");
    });
});
