import { describe, expect, it } from "vitest";
import { newer } from "../src/gameContext.ts";
import { gameInfo } from "./fixtures.ts";

describe("newer", () => {
    it("keeps a pushed game that is later than the fetched one", () => {
        const pushed = gameInfo({ currentTime: 5 });
        expect(newer(gameInfo({ currentTime: 4 }), pushed)).toBe(pushed);
    });

    it("takes the fetched game otherwise", () => {
        const fetched = gameInfo({ currentTime: 5 });
        expect(newer(fetched, null)).toBe(fetched);
        expect(newer(fetched, gameInfo({ currentTime: 5 }))).toBe(fetched);
    });
});
