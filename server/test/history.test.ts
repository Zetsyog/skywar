import { describe, expect, it } from "vitest";
import type { FightRecord } from "@skywar/engine";
import { InMemoryHistory, MAX_FIGHT_RECORDS } from "../src/game/history.ts";

function fight(id: number): FightRecord {
    return { id, tick: 0, islandId: 0, attackerId: 0, defenderId: 1, units: [], buildings: [], history: [] };
}

describe("in-memory history", () => {
    it("keeps each game's chat in order, apart from the other games", () => {
        const history = new InMemoryHistory();
        const message = (id: number) => ({ id, from: 0, channel: 1, text: `m${id.toString()}`, time: 0 });
        history.append(0, { chat: [message(0)], fights: [] });
        history.append(0, { chat: [message(1), message(2)], fights: [] });
        history.append(1, { chat: [message(0)], fights: [] });
        expect(history.chat(0).map((m) => m.id)).toEqual([0, 1, 2]);
        expect(history.chat(1)).toHaveLength(1);
        expect(history.chat(7)).toEqual([]);
    });

    it("finds a fight by id, and keeps only the last MAX_FIGHT_RECORDS", () => {
        const history = new InMemoryHistory();
        history.append(0, { chat: [], fights: [fight(0)] });
        expect(history.fight(0, 0)).toEqual(fight(0));
        expect(history.fight(0, 1)).toBeUndefined();
        expect(history.fight(1, 0)).toBeUndefined();
        history.append(0, { chat: [], fights: Array.from({ length: MAX_FIGHT_RECORDS }, (_, i) => fight(i + 1)) });
        expect(history.fight(0, 0)).toBeUndefined();
        expect(history.fight(0, MAX_FIGHT_RECORDS)).toBeDefined();
    });
});
