import { expect, test, type Page } from "@playwright/test";
import type { GameInfo, IslandInfo } from "@skywar/common";
import { failOnPageErrors, getGame, initialMapScroll, MAP_MARGIN } from "./helpers.ts";

// Playwright loads @skywar/common without the "source" condition: import only types from it, not enums
const BALLOON = "balloon";

/** From client/src/components/MapScreen.tsx */
const MARGIN = MAP_MARGIN;
/** How far above its island a docked fleet is centred */
const DOCKED_FLEET_Y = 30;
/** A Balloon's range, from common/src/rules/ships.ts */
const BALLOON_RANGE = 300;
/** Height of the status bar drawn over the bottom of the map */
const BOTTOM_BAR = 60;

interface Point {
    x: number;
    y: number;
}

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

const worldPos = (island: IslandInfo): Point => ({ x: island.attributes.x + MARGIN, y: island.attributes.y + MARGIN });

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

async function mapBox(page: Page) {
    const canvas = page.locator("#map-screen canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("the map canvas has no layout box");
    return box;
}

/**
 * Scroll the map so that `target` (world coordinates) is near the centre, by dragging
 * from empty water as a player would.
 * @returns the scroll: a world point p is drawn at p - scroll
 */
async function scrollTo(page: Page, game: GameInfo, target: Point): Promise<Point> {
    const box = await mapBox(page);
    const canvas = page.locator("#map-screen canvas");
    const current = initialMapScroll(game, box);
    const islands = game.attributes.islands.map((island) => {
        const p = worldPos(island);
        return { x: p.x - current.x, y: p.y - current.y };
    });
    const visible = islands.find((p) => p.x > 20 && p.y > 20 && p.x < box.width - 20 && p.y < box.height - BOTTOM_BAR);
    if (!visible) throw new Error("no island in the visible part of the map");

    // Pixi shows a pointer over an island once its scene accepts events. An island's position is the
    // top corner of its centre tile, whose middle is 2 px lower.
    await expect(async () => {
        await page.mouse.move(box.x + visible.x, box.y + visible.y + 2);
        await expect(canvas).toHaveCSS("cursor", "pointer", { timeout: 500 });
    }).toPass();

    const worldWidth = game.attributes.mapWidth + 2 * MARGIN;
    const worldHeight = game.attributes.mapHeight + 2 * MARGIN;
    const scroll = {
        x: clamp(target.x - box.width / 2, 0, worldWidth - box.width),
        y: clamp(target.y - (box.height - BOTTOM_BAR) / 2, 0, worldHeight - box.height),
    };
    // Drag by what is left to scroll, from a point far from every island whose end point stays on the canvas
    const drag = { x: scroll.x - current.x, y: scroll.y - current.y };
    let start: Point | undefined;
    for (let x = box.width - 20; x > 20 && !start; x -= 10) {
        for (let y = box.height - BOTTOM_BAR; y > 20 && !start; y -= 10) {
            const end = { x: x - drag.x, y: y - drag.y };
            if (end.x < 10 || end.y < 10 || end.x > box.width - 10 || end.y > box.height - BOTTOM_BAR) continue;
            if (islands.every((p) => distance(p, { x, y }) > 50)) start = { x, y };
        }
    }
    if (!start) throw new Error("no empty water to drag the map from");
    if (drag.x !== 0 || drag.y !== 0) {
        await page.mouse.move(box.x + start.x, box.y + start.y);
        await page.mouse.down();
        await page.mouse.move(box.x + start.x - drag.x, box.y + start.y - drag.y, { steps: 20 });
        await page.mouse.up();
    }
    return scroll;
}

/**
 * @returns the scroll once the map has moved onto a selected fleet: the fleet in the middle of the stage, the view
 * kept on the world (client/src/camera.ts followStep)
 */
function followedScroll(game: GameInfo, box: { width: number; height: number }, fleet: Point): Point {
    const worldWidth = game.attributes.mapWidth + 2 * MARGIN;
    const worldHeight = game.attributes.mapHeight + 2 * MARGIN;
    const corner = (center: number, screen: number, size: number) =>
        size <= screen ? (size - screen) / 2 : clamp(center - screen / 2, 0, size - screen);
    return { x: corner(fleet.x, box.width, worldWidth), y: corner(fleet.y, box.height, worldHeight) };
}

/** The map eases onto a selected fleet: well under a second from anywhere on the map */
const FOLLOW_SETTLE_MS = 1500;

/** A free island within the Balloon's range of the home island */
function freeIslandInRange(game: GameInfo, home: IslandInfo): IslandInfo {
    const island = game.attributes.islands.find(
        (i) => i.id !== home.id && i.attributes.owner === null && distance(worldPos(i), worldPos(home)) < BALLOON_RANGE,
    );
    if (!island) throw new Error("no free island within a Balloon's range of the home island");
    return island;
}

test("sends the Balloon to a free island, where it lands", async ({ page }) => {
    await page.goto("/play/");
    const box = await mapBox(page);
    const game = await getGame(page);
    const home = game.attributes.islands.find((i) => i.id === "0")!;
    const target = freeIslandInRange(game, home);
    const scroll = await scrollTo(page, game, {
        x: (worldPos(home).x + worldPos(target).x) / 2,
        y: (worldPos(home).y + worldPos(target).y) / 2,
    });

    // The home fleet is drawn centred above the island
    const fleetPos = { x: worldPos(home).x, y: worldPos(home).y - DOCKED_FLEET_Y };
    await page.mouse.click(box.x + fleetPos.x - scroll.x, box.y + fleetPos.y - scroll.y);
    await expect(page.locator("#fleet-info-panel")).toBeVisible();
    // The map moves onto the selected fleet
    await page.waitForTimeout(FOLLOW_SETTLE_MS);
    const followed = followedScroll(game, box, fleetPos);
    const onScreen = (p: Point) => ({ x: box.x + p.x - followed.x, y: box.y + p.y - followed.y });

    // Ctrl-click keeps only the Balloon selected
    await page.getByRole("img", { name: BALLOON }).click({ modifiers: ["ControlOrMeta"] });
    await expect(page.getByRole("img", { name: BALLOON }).locator("..")).toHaveClass(/selected/);
    await expect(page.locator("#fleet-info-panel .ship-icon.selected")).toHaveCount(1);
    await page.getByRole("button", { name: "Automatic landing" }).click();
    await expect(page.getByRole("button", { name: "Automatic landing" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "send" }).click();
    // While the destination is picked, the panel is hidden
    await expect(page.locator("#fleet-info-panel")).toBeHidden();

    const dest = onScreen(worldPos(target));
    await page.mouse.click(dest.x, dest.y + 2);

    await expect
        .poll(async () => {
            const island = (await getGame(page)).attributes.islands.find((i) => i.id === target.id);
            return island?.attributes.owner?.id;
        })
        .toBe(0);
});

test("scraps a unit from the home fleet", async ({ page }) => {
    await page.goto("/play/");
    const box = await mapBox(page);
    const game = await getGame(page);
    const home = game.attributes.islands.find((i) => i.id === "0")!;
    const before = home.attributes.fleets.find((f) => f.ownerId === 0)!.units.length;
    const scroll = await scrollTo(page, game, worldPos(home));

    await page.mouse.click(box.x + worldPos(home).x - scroll.x, box.y + worldPos(home).y - scroll.y - DOCKED_FLEET_Y);
    await expect(page.locator("#fleet-info-panel")).toBeVisible();

    // Ctrl-click keeps only the first ship selected
    await page
        .locator("#fleet-info-panel .ship-icon img")
        .first()
        .click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator("#fleet-info-panel .ship-icon.selected")).toHaveCount(1);
    // Delete scraps the selected ships, once confirmed
    await page.keyboard.press("Delete");
    await page.getByRole("alertdialog").getByRole("button", { name: "Yes" }).click();

    await expect
        .poll(async () => {
            const island = (await getGame(page)).attributes.islands.find((i) => i.id === "0");
            return island?.attributes.fleets.find((f) => f.ownerId === 0)?.units.length;
        })
        .toBe(before - 1);
});

test("closes the fleet panel on a click outside it", async ({ page }) => {
    await page.goto("/play/");
    const box = await mapBox(page);
    const game = await getGame(page);
    const home = game.attributes.islands.find((i) => i.id === "0")!;
    const scroll = await scrollTo(page, game, worldPos(home));

    await page.mouse.click(box.x + worldPos(home).x - scroll.x, box.y + worldPos(home).y - scroll.y - DOCKED_FLEET_Y);
    await expect(page.locator("#fleet-info-panel")).toBeVisible();
    // The top left corner of the map, away from the panel on the right
    await page.mouse.click(box.x + 20, box.y + 20);
    await expect(page.locator("#fleet-info-panel")).toBeHidden();
});
