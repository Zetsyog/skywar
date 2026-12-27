import { describe, expect, it } from "vitest";
import { IslandNewsKind } from "@skywar/common";
import { addNews, MAX_ISLAND_NEWS } from "../src/island.ts";
import { setupGame } from "./helpers.ts";

describe("addNews", () => {
    it("keeps the island's latest MAX_ISLAND_NEWS news, oldest first", () => {
        const { island } = setupGame();
        for (let tick = 0; tick < MAX_ISLAND_NEWS + 5; tick++)
            addNews(island, { tick, kind: IslandNewsKind.STARVATION });
        expect(island.news).toHaveLength(MAX_ISLAND_NEWS);
        expect(island.news[0]?.tick).toBe(5);
        expect(island.news.at(-1)?.tick).toBe(MAX_ISLAND_NEWS + 4);
    });
});
