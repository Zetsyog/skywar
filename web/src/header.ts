/** How many banners the visitor's header picks from: `banner1.jpg` to `banner4.jpg` */
export const BANNER_COUNT = 4;

const BANNER_KEY = "skywar.banner";

/**
 * @returns the banner of this visit, 1 to BANNER_COUNT: picked at random on the first page of the visit, then kept
 * in the session's storage, so it does not change from page to page
 */
export function visitBanner(storage: Storage, random: () => number = Math.random): number {
    const kept = Number(storage.getItem(BANNER_KEY));
    if (Number.isInteger(kept) && kept >= 1 && kept <= BANNER_COUNT) return kept;
    const picked = 1 + Math.floor(random() * BANNER_COUNT);
    storage.setItem(BANNER_KEY, picked.toString());
    return picked;
}

/** The largest number the brass counter of the player's header shows */
export const COUNTER_MAX = 999;

/** @returns the three digits the credit counter shows, and whether the balance is above them ("999+") */
export function counterDigits(credits: number): { digits: [number, number, number]; more: boolean } {
    const shown = Math.max(0, Math.min(COUNTER_MAX, Math.floor(credits)));
    return { digits: [Math.floor(shown / 100), Math.floor(shown / 10) % 10, shown % 10], more: credits > COUNTER_MAX };
}
