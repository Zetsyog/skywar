import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BuildingType, IslandNewsKind, ShipType, Technology, Tile, type ConstructionOrder } from "@skywar/common";
import { IslandInfoPanel, stackYard, yardGapAt } from "../src/components/IslandInfoPanel.tsx";
import { remote } from "../src/remote.ts";
import { DEFAULT_SETTINGS, type Settings } from "../src/settings.ts";
import { construct, gameInfo, islandInfo } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

const order = (type: ConstructionOrder["type"], material: number): ConstructionOrder => ({
    type,
    cost: { material, ether: 0, population: 0 },
    timeCost: 100,
    inQueue: 0,
    lacks: [],
    waits: [],
});

const island = islandInfo({
    name: "Ile du Sucre",
    population: 4,
    food: 9,
    attack: 2,
    defense: 3,
    availableConstructions: [
        order(BuildingType.WEAVER, 120),
        order(BuildingType.PUMP, 60),
        order(ShipType.APICOPTER, 30),
    ],
});

function renderPanel(
    props: Partial<Parameters<typeof IslandInfoPanel>[0]> = {},
    game = gameInfo(),
    settings: Settings = DEFAULT_SETTINGS,
) {
    const callbacks = {
        onBuildingSelected: vi.fn(),
        onShipSelected: vi.fn(),
        onCancel: vi.fn(),
        onSwap: vi.fn(),
    };
    const view = renderWithGame(
        <IslandInfoPanel islandInfo={island} showBuildingSelector={false} {...callbacks} {...props} />,
        { gameInfo: game, settings },
    );
    return { ...view, ...callbacks };
}

/** Open the yard's tab */
function openYard() {
    fireEvent.click(screen.getByRole("img", { name: "Yard" }));
}

/** Render the panel with its yard open */
function renderYard(...args: Parameters<typeof renderPanel>) {
    const view = renderPanel(...args);
    openYard();
    return view;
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

    it("opens on the events of the island", () => {
        renderPanel();
        expect(document.getElementById("activity")).toHaveClass("active");
        expect(screen.getByText("Nothing happened yet")).toBeInTheDocument();
        expect(document.querySelector(".yard")).toBeNull();
    });

    it("offers only ships in the ship tab, and orders the one clicked", async () => {
        const { onShipSelected } = renderPanel();
        await userEvent.click(screen.getByRole("img", { name: "Ships" }));
        expect(screen.queryByRole("img", { name: BuildingType.WEAVER })).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("img", { name: ShipType.APICOPTER }));
        expect(onShipSelected).toHaveBeenCalledWith(ShipType.APICOPTER, 1);
    });

    it("orders several ships at once, between 1 and 99", async () => {
        const { onShipSelected } = renderPanel();
        await userEvent.click(screen.getByRole("img", { name: "Ships" }));
        const count = screen.getByRole("spinbutton", { name: "Ships per order" });
        fireEvent.change(count, { target: { value: "5" } });
        await userEvent.click(screen.getByRole("img", { name: ShipType.APICOPTER }));
        expect(onShipSelected).toHaveBeenLastCalledWith(ShipType.APICOPTER, 5);

        fireEvent.change(count, { target: { value: "500" } });
        expect(count).toHaveValue(99);
        fireEvent.change(count, { target: { value: "" } });
        expect(count).toHaveValue(1);
    });

    it("offers only buildings while a tile is selected, and orders the one clicked", async () => {
        const { onBuildingSelected } = renderPanel({ showBuildingSelector: true });
        expect(screen.queryByRole("img", { name: ShipType.APICOPTER })).not.toBeInTheDocument();

        await userEvent.click(screen.getByRole("img", { name: BuildingType.WEAVER }));
        expect(onBuildingSelected).toHaveBeenCalledWith(BuildingType.WEAVER);
    });

    it("leaves out the buildings that cannot stand on the selected tile", () => {
        renderPanel({ showBuildingSelector: true, selectedTile: Tile.ETHER });
        expect(screen.queryByRole("img", { name: BuildingType.WEAVER })).not.toBeInTheDocument();
        expect(screen.getByRole("img", { name: BuildingType.PUMP })).toBeInTheDocument();
    });

    it("leaves out the constructions whose requirements are unmet, but shows those short of resources", () => {
        const locked = islandInfo({
            availableConstructions: [
                { ...order(BuildingType.WEAVER, 120), lacks: [{ kind: "building", building: BuildingType.SCHOOL }] },
                { ...order(BuildingType.FIELD, 15), lacks: [{ kind: "unique" }] },
                {
                    ...order(BuildingType.PUMP, 60),
                    lacks: [{ kind: "resources", missing: { material: 20, ether: 0, population: 0 } }],
                },
            ],
        });
        renderPanel({ islandInfo: locked, showBuildingSelector: true });
        expect(screen.queryByRole("img", { name: BuildingType.WEAVER })).not.toBeInTheDocument();
        expect(screen.queryByRole("img", { name: BuildingType.FIELD })).not.toBeInTheDocument();
        expect(screen.getByRole("img", { name: BuildingType.PUMP }).closest(".construction-order")).toHaveAttribute(
            "aria-disabled",
            "true",
        );
    });

    it("lists the constructions that lack only a technology when the technology mask is off", () => {
        const locked = islandInfo({
            availableConstructions: [
                { ...order(BuildingType.WEAVER, 120), lacks: [{ kind: "building", building: BuildingType.SCHOOL }] },
                {
                    ...order(BuildingType.PUMP, 60),
                    lacks: [{ kind: "technology", technology: Technology.GEOLOGY }],
                },
            ],
        });
        const { unmount } = renderPanel({ islandInfo: locked, showBuildingSelector: true });
        expect(screen.queryByRole("img", { name: BuildingType.PUMP })).not.toBeInTheDocument();
        unmount();
        renderPanel({ islandInfo: locked, showBuildingSelector: true }, gameInfo(), {
            ...DEFAULT_SETTINGS,
            technologyMask: false,
        });
        expect(screen.queryByRole("img", { name: BuildingType.WEAVER })).not.toBeInTheDocument();
        const pump = screen.getByRole("img", { name: BuildingType.PUMP }).closest(".construction-order");
        expect(pump).toHaveAttribute("aria-disabled", "true");
        expect(pump).toHaveAttribute("aria-description", "Needs the Geology technology");
    });

    it("lists, greyed, the constructions whose building is missing when that setting is on", () => {
        const locked = islandInfo({
            availableConstructions: [
                { ...order(BuildingType.WEAVER, 120), lacks: [{ kind: "building", building: BuildingType.SCHOOL }] },
                { ...order(BuildingType.FIELD, 15), lacks: [{ kind: "unique" }] },
            ],
        });
        renderPanel({ islandInfo: locked, showBuildingSelector: true }, gameInfo(), {
            ...DEFAULT_SETTINGS,
            showUnavailable: true,
        });
        expect(screen.queryByRole("img", { name: BuildingType.FIELD })).not.toBeInTheDocument();
        const weaver = screen.getByRole("img", { name: BuildingType.WEAVER }).closest(".construction-order");
        expect(weaver).toHaveClass("greyed");
        expect(weaver).toHaveAttribute("aria-disabled", "true");
        expect(weaver).toHaveAttribute("aria-description", "Needs a School");
    });

    it("says in a building's hint what it brings on this island, and where it comes from", async () => {
        const windmill = { type: BuildingType.WINDMILL, size: 1, x: 3, y: 3, id: 9, life: 1, maxLife: 1, progress: 1 };
        const fields = islandInfo({
            placedBuildings: [windmill],
            availableConstructions: [order(BuildingType.FIELD, 15)],
        });
        renderPanel({ islandInfo: fields, showBuildingSelector: true });
        await userEvent.hover(screen.getByRole("img", { name: BuildingType.FIELD }));
        const effects = screen.getByRole("tooltip").querySelector(".hint-effects")!;
        expect(effects).toHaveTextContent("+4 food (base +2, Windmill +2, Ethereal fertilizer +2, Tractor +4)");
        expect(effects.querySelectorAll(".inactive")).toHaveLength(2);
    });

    it("hides the tabs in the build menu, as the original's build skin has none (Board.setSkin)", () => {
        renderPanel({ showBuildingSelector: true });
        expect(screen.queryByRole("img", { name: "Ships" })).not.toBeInTheDocument();
    });

    it("shows a building's details in place of the tabs and their content", () => {
        renderPanel({ buildingDetail: <p>Details here</p> });
        expect(screen.getByText("Details here")).toBeInTheDocument();
        expect(screen.queryByRole("img", { name: "Activity" })).not.toBeInTheDocument();
    });

    it("counts down the time left of a started construction", () => {
        vi.useFakeTimers({ now: 1_000_000 });
        const game = gameInfo({ startTime: 1_000_000, tickDuration: 5 });
        const started = islandInfo({ yard: [construct(BuildingType.WEAVER, { started: true })] }); // 30 ticks of 5 s
        renderYard({ islandInfo: started }, game);
        expect(screen.getByText("0h 2m 25s")).toBeInTheDocument();

        act(() => {
            vi.advanceTimersByTime(5000);
        });
        expect(screen.getByText("0h 2m 20s")).toBeInTheDocument();
    });

    it("shows the build menu icon, name and progress of each queued building and ship", () => {
        const queued = islandInfo({
            yard: [construct(BuildingType.WEAVER, { started: true, progress: 0.4 }), construct(ShipType.APICOPTER)],
        });
        renderYard({ islandInfo: queued }, gameInfo({ startTime: Date.now() - 55_000 })); // 60 s of 150 s
        expect(screen.getByRole("img", { name: BuildingType.WEAVER })).toHaveAttribute(
            "src",
            expect.stringMatching(/assets\/island\/buildings\/weaver\.png$/),
        );
        expect(screen.getByRole("img", { name: ShipType.APICOPTER })).toHaveAttribute(
            "src",
            expect.stringMatching(/assets\/ship\/square\/apicopter\.png$/),
        );
        expect(screen.getByText("Weaver")).toBeInTheDocument();
        expect(screen.getAllByRole("progressbar")[0]).toHaveAttribute("aria-valuenow", "40");
    });

    it("moves the bar of the item being built every second, between ticks", () => {
        vi.useFakeTimers();
        // 30 ticks of 5 s: tick 0 is reached as the game is read, and the item ends 150 s later
        const building = islandInfo({ yard: [construct(BuildingType.WEAVER, { started: true, progress: 0 })] });
        renderYard({ islandInfo: building }, gameInfo({ startTime: Date.now() + 5000 }));
        const bar = screen.getByRole("progressbar");
        expect(bar).toHaveAttribute("aria-valuenow", "0");
        act(() => {
            vi.advanceTimersByTime(75_000);
        });
        expect(bar).toHaveAttribute("aria-valuenow", "50");
    });

    it("shows the full duration of a construction that has not started", () => {
        const waiting = islandInfo({ yard: [construct(BuildingType.WEAVER, { counter: { start: -1, end: 59 } })] });
        renderYard({ islandInfo: waiting });
        expect(screen.getByText("0h 5m 0s").closest(".construct")).toHaveClass("waiting");
    });

    it("shows the total time of the yard only when the setting is on", () => {
        const yard = islandInfo({
            yard: [
                construct(BuildingType.WEAVER, { counter: { start: -1, end: 59 } }),
                construct(ShipType.APICOPTER, { counter: { start: -1, end: 11 } }),
            ],
        });
        const { unmount } = renderYard({ islandInfo: yard });
        expect(screen.queryByText(/Total time/)).not.toBeInTheDocument();
        unmount();
        renderYard({ islandInfo: yard }, gameInfo(), { ...DEFAULT_SETTINGS, yardTotalTime: true });
        expect(screen.getByText("Total time: 0h 6m 0s")).toBeInTheDocument();
    });

    it("gives the in-game help of the island counters", async () => {
        renderPanel();
        await userEvent.hover(document.getElementById("food")!);
        expect(screen.getByRole("tooltip")).toHaveTextContent("FoodRaise it to make your population grow.");
    });

    it("says when the next inhabitant comes, even without the in-game help", async () => {
        const growing = islandInfo({ growth: { start: 0, end: 12 } });
        renderPanel({ islandInfo: growing }, gameInfo(), { ...DEFAULT_SETTINGS, inGameHelp: false });
        await userEvent.hover(document.getElementById("population")!);
        expect(screen.getByRole("tooltip")).toHaveTextContent(/^Next inhabitant:\d+h \d+m \d+s$/);
    });

    it("says when a construction is paused", () => {
        const paused = islandInfo({ yard: [construct(BuildingType.WEAVER, { started: true, paused: true })] });
        renderYard({ islandInfo: paused });
        expect(screen.getByText("Paused").closest(".construct")).toHaveClass("paused");
    });

    it("says that the head of the yard waits, and for what in its hint", async () => {
        const blocked = islandInfo({
            yard: [
                construct(BuildingType.WEAVER, {
                    waits: [{ kind: "resources", missing: { material: 20, ether: 0, population: 0 } }],
                }),
            ],
        });
        renderYard({ islandInfo: blocked });
        expect(screen.getByText("Waiting").closest(".construct")).toHaveClass("blocked");
        await userEvent.hover(screen.getByRole("img", { name: "weaver" }));
        expect(screen.getByRole("tooltip")).toHaveTextContent("Missing 20 material");
    });

    it("stacks queued ships of the same type, and cancels one or, with shift, the whole stack", async () => {
        const yard = islandInfo({
            yard: [
                construct(ShipType.APICOPTER, { id: 10, started: true }),
                construct(ShipType.APICOPTER, { id: 11 }),
                construct(ShipType.APICOPTER, { id: 12 }),
                construct(ShipType.BALLOON, { id: 13 }),
            ],
        });
        const { onCancel } = renderYard({ islandInfo: yard });
        expect(screen.getByText("×2")).toBeInTheDocument();

        const cancels = screen.getAllByRole("button", { name: "Cancel Apicopter" });
        expect(cancels).toHaveLength(2);
        await userEvent.click(cancels[1]!);
        expect(onCancel).toHaveBeenLastCalledWith(11, false);

        const user = userEvent.setup();
        await user.keyboard("{Shift>}");
        await user.click(cancels[1]!);
        expect(onCancel).toHaveBeenLastCalledWith(11, true);
    });

    describe("reordering the yard", () => {
        const YARD = [
            construct(BuildingType.WEAVER, { id: 20, started: true }),
            construct(ShipType.APICOPTER, { id: 21 }),
            construct(ShipType.APICOPTER, { id: 22 }),
            construct(BuildingType.FARM, { id: 23 }),
        ];
        const lines = () => [...document.querySelectorAll<HTMLElement>(".construct")];
        const bar = () => document.querySelector<HTMLElement>(".yard-insert");
        const dataTransfer = { setData: vi.fn(), effectAllowed: "" };
        const drag = (line: number) => fireEvent.dragStart(lines()[line]!, { dataTransfer });
        /** Fire a drag event on the yard at a height; its rectangle is at 0, 0 and not scaled */
        const dragAt = (type: "dragenter" | "dragover" | "drop", y: number) =>
            fireEvent(
                document.querySelector(".yard")!,
                new MouseEvent(type, { bubbles: true, cancelable: true, clientY: y }),
            );

        it("moves an item before the line whose first half it is dropped on", () => {
            const { onSwap } = renderYard({ islandInfo: islandInfo({ yard: YARD }) });
            drag(2);
            expect(dataTransfer.setData).toHaveBeenCalledWith("text/plain", "23");
            dragAt("dragover", 10);
            dragAt("drop", 10);
            expect(onSwap).toHaveBeenCalledExactlyOnceWith(23, 20);
            expect(bar()).toBeNull();
        });

        it("moves an item past a whole stack of ships, or before it", () => {
            const { onSwap } = renderYard({ islandInfo: islandInfo({ yard: YARD }) });
            drag(0);
            dragAt("drop", 55 + 40);
            expect(onSwap).toHaveBeenLastCalledWith(20, 22);
            drag(2);
            dragAt("drop", 55 + 10);
            expect(onSwap).toHaveBeenLastCalledWith(23, 21);
        });

        it("moves an item last when dropped under the last line", () => {
            const { onSwap } = renderYard({ islandInfo: islandInfo({ yard: YARD }) });
            drag(1);
            dragAt("dragover", 300);
            expect(bar()!.style.top).toBe("168px");
            dragAt("drop", 300);
            expect(onSwap).toHaveBeenCalledExactlyOnceWith(21, 23);
        });

        it("shows a bar where the item goes, and moves the lines after it down", () => {
            renderYard({ islandInfo: islandInfo({ yard: YARD }) }, gameInfo(), {
                ...DEFAULT_SETTINGS,
                yardTotalTime: true,
            });
            drag(2);
            expect(bar()).toBeNull();
            dragAt("dragover", 40);
            expect(bar()!.style.top).toBe("58px");
            expect(lines().map((line) => line.style.top)).toEqual(["0px", "10px", "10px"]);
            expect(document.querySelector<HTMLElement>(".yard-total")!.style.top).toBe("10px");

            fireEvent.dragLeave(document.querySelector(".yard")!);
            expect(bar()).toBeNull();
            dragAt("dragover", 40);
            fireEvent.dragEnd(lines()[2]!);
            expect(bar()).toBeNull();
            expect(lines().map((line) => line.style.top)).toEqual(["0px", "0px", "0px"]);
        });

        it("accepts the drop as soon as the item enters a line", () => {
            renderYard({ islandInfo: islandInfo({ yard: YARD }) });
            // fireEvent gives false once the default is prevented
            expect(dragAt("dragenter", 10)).toBe(true);
            drag(2);
            expect(dragAt("dragenter", 10)).toBe(false);
            expect(bar()).not.toBeNull();
        });

        it("shows no bar and sends no order where the drop changes nothing", () => {
            const { onSwap } = renderYard({ islandInfo: islandInfo({ yard: YARD }) });
            for (const y of [40, 55 + 10, 55 + 40, 110 + 10]) {
                drag(1);
                dragAt("dragover", y);
                expect(bar()).toBeNull();
                dragAt("drop", y);
            }
            expect(onSwap).not.toHaveBeenCalled();
        });

        it("lets go of the item dragged once it is finished", () => {
            const onSwap = vi.fn();
            const panel = (yard: typeof YARD) => (
                <IslandInfoPanel
                    islandInfo={islandInfo({ yard })}
                    showBuildingSelector={false}
                    onBuildingSelected={vi.fn()}
                    onShipSelected={vi.fn()}
                    onCancel={vi.fn()}
                    onSwap={onSwap}
                />
            );
            const { setUi } = renderWithGame(panel(YARD));
            openYard();
            drag(0);
            dragAt("dragover", 300);
            expect(bar()).not.toBeNull();
            setUi(panel(YARD.slice(1)));
            expect(bar()).toBeNull();
            dragAt("drop", 300);
            expect(onSwap).not.toHaveBeenCalled();
        });
    });

    it("lists the island news, newest first", async () => {
        const news = islandInfo({
            events: [
                { tick: 1, kind: IslandNewsKind.STARVATION },
                { tick: 2, kind: IslandNewsKind.NEW_BUILDING, building: BuildingType.FARM },
                { tick: 3, kind: IslandNewsKind.NEW_SHIP, ship: ShipType.ATLAS },
            ],
        });
        renderPanel({ islandInfo: news });
        await userEvent.click(screen.getByRole("img", { name: "Activity" }));
        const items = document.querySelectorAll(".war-card");
        expect(items).toHaveLength(3);
        expect(items[0]).toHaveTextContent(/Atlas is ready\.$/);
        expect(items[1]).toHaveTextContent(/The Farm is working\.$/);
        expect(items[2]).toHaveTextContent(/An inhabitant starved\.$/);
    });

    it("names the player who colonised the island", async () => {
        renderPanel({ islandInfo: islandInfo({ events: [{ tick: 4, kind: IslandNewsKind.COLONIZE, playerId: 0 }] }) });
        await userEvent.click(screen.getByRole("img", { name: "Activity" }));
        expect(document.querySelector(".war-card")).toHaveTextContent(/Tester takes control of the island!$/);
    });

    it("opens the report of an attack with its fight history", async () => {
        const attack = {
            fightId: 7,
            attackerId: 0,
            defenderId: null,
            attackerDamage: 15,
            defenderDamage: 0,
            towerDamage: 0,
            attackerLosses: [],
            defenderLosses: [ShipType.APICOPTER],
            buildingDamage: 0,
            yardDamage: 0,
            buildingLosses: [],
            populationDamage: 0,
            populationLosses: 2,
        };
        const getFight = vi.spyOn(remote, "getFight").mockResolvedValue({
            type: "fights",
            id: "7",
            attributes: {
                tick: 5,
                islandId: 0,
                attackerId: 0,
                defenderId: 1,
                units: [
                    { id: 1, type: ShipType.DRAKKAR, ownerId: 0, life: 60, maxLife: 60, isAttacker: true },
                    { id: 2, type: ShipType.APICOPTER, ownerId: 1, life: 15, maxLife: 20, isAttacker: false },
                ],
                buildings: [],
                history: [
                    {
                        kind: "assault",
                        assaults: [{ source: { kind: "unit", id: 1 }, target: { kind: "unit", id: 2 }, damage: 15 }],
                    },
                    { kind: "destroy", actors: [{ kind: "unit", id: 2 }] },
                ],
            },
        });
        renderPanel({ islandInfo: islandInfo({ events: [{ tick: 5, kind: IslandNewsKind.ATTACK, attack }] }) });
        await userEvent.click(screen.getByRole("img", { name: "Activity" }));
        expect(document.querySelector(".war-card")).toHaveTextContent(/Tester attacks!/);
        await userEvent.click(screen.getByRole("button", { name: "Report" }));
        expect(screen.getByText("1 Apicopter")).toBeInTheDocument();
        expect(await screen.findByText("Drakkar #1 hits Apicopter #2 for 15")).toBeInTheDocument();
        expect(screen.getByText("Destroyed: Apicopter #2")).toBeInTheDocument();
        expect(getFight).toHaveBeenCalledWith(7, expect.anything());
        await userEvent.click(screen.getByRole("button", { name: "Close the report" }));
        expect(screen.getByRole("button", { name: "Report" })).toBeInTheDocument();
    });

    it("says when nothing happened yet", async () => {
        renderPanel();
        await userEvent.click(screen.getByRole("img", { name: "Activity" }));
        expect(screen.getByText("Nothing happened yet")).toBeInTheDocument();
    });
});

describe("yardGapAt", () => {
    it("goes before or after a line, by the half of it", () => {
        expect(yardGapAt(55 + 10, 3)).toBe(1);
        expect(yardGapAt(55 + 40, 3)).toBe(2);
    });

    it("stays in the list", () => {
        expect(yardGapAt(-60, 3)).toBe(0);
        expect(yardGapAt(900, 3)).toBe(3);
    });
});

describe("stackYard", () => {
    it("never stacks buildings or started ships", () => {
        const entries = stackYard([
            construct(ShipType.APICOPTER, { id: 0, started: true }),
            construct(ShipType.APICOPTER, { id: 1 }),
            construct(BuildingType.FARM, { id: 2 }),
            construct(BuildingType.FARM, { id: 3 }),
        ]);
        expect(entries.map((e) => [e.construct.id, e.count])).toEqual([
            [0, 1],
            [1, 1],
            [2, 1],
            [3, 1],
        ]);
    });
});

describe("stackYard without stacking", () => {
    it("gives each queued ship its own entry", () => {
        const yard = [construct(ShipType.APICOPTER, { id: 0 }), construct(ShipType.APICOPTER, { id: 1 })];
        expect(stackYard(yard).map((e) => e.count)).toEqual([2]);
        expect(stackYard(yard, false).map((e) => e.count)).toEqual([1, 1]);
    });
});
