import { expect, test, type Page } from "@playwright/test";

/** A phone, a bigger phone, a tablet that is scaled, and one that is nearly the frame's width */
const SIZES = [
    { name: "narrow phone", width: 320, height: 640 },
    { name: "phone", width: 375, height: 700 },
    { name: "small tablet", width: 700, height: 900 },
    { name: "tablet", width: 800, height: 600 },
];

const VISITOR_PAGES = ["/", "/present", "/signup", "/login", "/bonus", "/no-such-page"];
const PLAYER_PAGES = ["/", "/players", "/history", "/mail", "/settings"];

/** The page is as wide as the window: nothing pushes it sideways */
async function expectNoSidewaysScroll(page: Page, path: string) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const extra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(extra, `${path} is wider than the window`).toBeLessThanOrEqual(0);
}

for (const size of SIZES) {
    test.describe(`${size.name}, ${size.width.toString()} px`, () => {
        test.use({ viewport: { width: size.width, height: size.height } });

        test("the pages of a visitor fit the width", async ({ page }) => {
            for (const path of VISITOR_PAGES) await expectNoSidewaysScroll(page, path);
        });

        test("the pages of a player fit the width", async ({ page }) => {
            await page.goto("/");
            await page.getByRole("textbox", { name: "Name" }).fill(`Eve${size.width.toString()}`);
            await page.getByRole("button", { name: "Log in" }).click();
            await expect(page.getByRole("banner")).toBeVisible();
            for (const path of PLAYER_PAGES) await expectNoSidewaysScroll(page, path);
        });
    });
}
