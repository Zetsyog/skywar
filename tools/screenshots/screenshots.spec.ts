import { expect, type Page, test } from "@playwright/test";
import type { IslandInfo } from "@skywar/common";
import {
    failOnPageErrors,
    getGame,
    getIsland,
    initialMapScroll,
    MAP_MARGIN,
    openBuildMenu,
    player,
} from "../../e2e/helpers.ts";

// The pictures of the README, in docs/screenshots. The order matters: the game's ticks go on, so the research comes
// first, while its queue is full, and the town is built before the pictures that show it.
// Playwright loads @skywar/common without the "source" condition, so enums are written as strings.

const FOLDER = "docs/screenshots";

/** Built one after the other on player 0's island, the ones the next need first */
const TOWN = [
    "field",
    "workshop",
    "school",
    "university",
    "quarry",
    "field",
    "weaver",
    "windmill",
    "pump",
    "barracks",
    "watch_tower",
    "laboratory",
    "farm",
];

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

/** Wait for the pictures and the canvas to be drawn, then save the window */
async function save(page: Page, name: string) {
    await page.waitForLoadState("load");
    await page.evaluate(() => document.fonts.ready);
    // Pixi draws its textures some frames after they are loaded, and nothing in the page tells when
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${FOLDER}/${name}.jpg`, quality: 90 });
}

/** The tiles of an island, from its centre outward */
function tilesFromCentre(island: IslandInfo): { x: number; y: number }[] {
    return island.attributes.grid
        .flatMap((column, x) => Array.from(column, (_, y) => ({ x, y })))
        .sort((a, b) => Math.hypot(a.x - 12, a.y - 12) - Math.hypot(b.x - 12, b.y - 12));
}

/** Order the building on the first tile, from the centre, that the server accepts, and wait until it stands */
async function build(page: Page, type: string) {
    const count = (island: IslandInfo) =>
        island.attributes.placedBuildings
            .filter((b) => b.progress >= 1)
            .map((b): string => b.type)
            .filter((built) => built === type).length;
    const island = await getIsland(page, 0);
    const before = count(island);
    let refusal = "";
    for (const tile of tilesFromCentre(island)) {
        // (12, 12) stays free for the build menu's picture: a 2×2 covers x..x+1, y-1..y
        if ((tile.x === 11 || tile.x === 12) && (tile.y === 12 || tile.y === 13)) continue;
        const res = await page.request.post("/api/game/0/build", {
            data: { kind: "building", islandId: 0, type, ...tile },
        });
        if (res.ok()) {
            await expect.poll(async () => count(await getIsland(page, 0)), { timeout: 60_000 }).toBe(before + 1);
            return;
        }
        refusal = await res.text();
    }
    throw new Error(`no tile for ${type}: ${refusal}`);
}

test("research", async ({ page }) => {
    await page.goto("/play/?screen=research");
    await expect(page.locator("#research-screen .research-slot.queued").first()).toBeVisible();
    await save(page, "research");
});

test("the town", async ({ page }) => {
    test.setTimeout(400_000);
    for (const type of TOWN) await build(page, type);
});

test("island", async ({ page }) => {
    await page.goto("/play/?screen=isle&island=0");
    await expect(page.locator("#isle-screen canvas")).toBeVisible();
    await page.getByRole("img", { name: "Yard" }).click();
    // Something in the yard
    for (const [type, count] of [
        ["mire", 3],
        ["drakkar", 4],
        ["apicopter", 4],
    ]) {
        const res = await page.request.post("/api/game/0/build", { data: { kind: "ship", islandId: 0, type, count } });
        expect(res.ok(), await res.text()).toBe(true);
    }
    await save(page, "island");
});

test("build menu", async ({ page }) => {
    await page.goto("/play/?screen=isle&island=0");
    await openBuildMenu(page, 12, 12);
    await save(page, "build-menu");
});

test("map", async ({ page }) => {
    await page.goto("/play/?screen=map");
    const canvas = page.locator("#map-screen canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("the map canvas has no layout box");
    // Select the fleet docked over player 0's island, for its panel
    const scroll = initialMapScroll(await getGame(page), box);
    const { x, y } = (await getIsland(page, 0)).attributes;
    await expect(async () => {
        await page.mouse.click(box.x + x + MAP_MARGIN - scroll.x, box.y + y + MAP_MARGIN - scroll.y - 30);
        await expect(page.locator("#fleet-info-panel")).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await save(page, "map");
});

test("chat", async ({ page }) => {
    const lines: [number, string][] = [
        [2, "Nice archipelago. Shame about the neighbours."],
        [1, "Player 0, a pact? You take the west, I take the east."],
        [0, "Deal. Keep your Drakkars away from my quarry."],
        [3, "I can read this, you know."],
    ];
    for (const [author, text] of lines) {
        const res = await page.request.post("/api/game/0/chat", {
            data: { text, channel: 0xff },
            headers: { "x-player-id": author.toString() },
        });
        expect(res.ok()).toBe(true);
    }
    await page.goto("/play/?screen=chat");
    await expect(page.getByRole("list", { name: "Messages" })).toContainText("I can read this");
    await save(page, "chat");
});

/** A fight on the island: no fight happens in the dev game on its own, so the server's answers are given one */
function stagedFight(home: IslandInfo) {
    const unit = (id: number, type: string, life: number, isAttacker: boolean) => ({
        id,
        type,
        ownerId: isAttacker ? 1 : 0,
        life,
        maxLife: life,
        isAttacker,
    });
    const units = [
        ...[1, 2, 3].map((i) => unit(1000 + i, "drakkar", 60, true)),
        ...[4, 5].map((i) => unit(1000 + i, "mire", 90, true)),
        ...[1, 2, 3, 4, 5].map((i) => unit(2000 + i, "apicopter", 20, false)),
        ...[6, 7].map((i) => unit(2000 + i, "condor", 40, false)),
    ];
    const volley = (sources: number[], targets: number[], damage: number) => ({
        kind: "assault",
        assaults: sources.map((id, i) => ({
            source: { kind: "unit", id },
            target: { kind: "unit", id: targets[i % targets.length] },
            damage,
        })),
    });
    const attackers = [1001, 1002, 1003, 1004, 1005];
    return {
        type: "fights",
        id: "99",
        attributes: {
            tick: 1,
            islandId: 0,
            attackerId: 1,
            defenderId: 0,
            units,
            buildings: home.attributes.placedBuildings.map((b, i) => ({
                id: 500 + i,
                type: b.type,
                x: b.x,
                y: b.y,
                life: b.life,
                maxLife: b.maxLife,
                progress: 1,
            })),
            history: [
                volley(attackers, [2001, 2002, 2006], 10),
                volley([2001, 2002, 2003, 2004, 2005, 2006, 2007], attackers, 6),
                { kind: "destroy", actors: [{ kind: "unit", id: 2001 }] },
                volley(attackers, [2002, 2003, 2007], 10),
            ],
        },
    };
}

test("fight", async ({ page }) => {
    const attack = {
        fightId: 99,
        attackerId: 1,
        defenderId: 0,
        attackerDamage: 100,
        defenderDamage: 42,
        towerDamage: 0,
        attackerLosses: [],
        defenderLosses: ["apicopter"],
        buildingDamage: 0,
        yardDamage: 0,
        buildingLosses: [],
        populationDamage: 0,
        populationLosses: 0,
    };
    const home = await getIsland(page, 0);
    await page.route("**/api/game/0/island/0", async (route) => {
        const response = await route.fetch();
        const island = ((await response.json()) as { data: IslandInfo }).data;
        const events = [...island.attributes.events, { tick: 1, kind: "attack", attack }];
        await route.fulfill({ response, json: { data: { ...island, attributes: { ...island.attributes, events } } } });
    });
    await page.route("**/api/game/0/fight/99", (route) => route.fulfill({ json: { data: stagedFight(home) } }));

    await page.goto("/play/?screen=isle&island=0");
    await page.getByRole("img", { name: "Activity" }).click();
    await page
        .locator(".war-card")
        .filter({ hasText: "Player 1 attacks!" })
        .getByRole("button", { name: "Report" })
        .click();
    await page.getByRole("button", { name: "Replay the fight" }).click();
    const replay = page.getByRole("dialog", { name: "Fight replay" });
    await expect(replay).toContainText("Step 1 / 4", { timeout: 10_000 });
    // In the middle of the volley: no wait for the page to settle
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${FOLDER}/fight.jpg`, quality: 90 });
});

test("home", async ({ browser }) => {
    // Another player's open game, for the game browser to have something to join
    const host = await player(browser, "Calypso");
    const res = await host.request.post("/api/games", {
        data: { players: 4, map: "medium", speed: "normal", race: "race0" },
        headers: { origin: new URL(host.url()).origin },
    });
    expect(res.ok(), await res.text()).toBe(true);
    const page = await player(browser, "Commodore");
    await expect(page.getByRole("button", { name: "Create the game" })).toBeVisible();
    await page.setViewportSize({ width: 1040, height: 900 });
    await save(page, "home");
    await host.context().close();
    await page.context().close();
});

test.describe("phone", () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

    test("phone", async ({ page }) => {
        await page.goto("/play/?screen=isle&island=0");
        await expect(page.locator("#phone-tabs")).toBeVisible();
        await save(page, "phone");
    });
});
