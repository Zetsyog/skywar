import { describe, expect, it, vi } from "vitest";

/** What the fake pool saw: every statement, and the client released */
const seen: string[] = [];
const client = {
    query: vi.fn((text: string) => {
        seen.push(text);
        return Promise.resolve({ rows: [{ text }] });
    }),
    release: vi.fn(),
};

vi.mock("pg", () => ({
    default: {
        Pool: class {
            query = client.query;
            connect = () => Promise.resolve(client);
            end = vi.fn(() => Promise.resolve());
        },
    },
}));

const { connectPostgres } = await import("../src/db/db.ts");

describe("connectPostgres", () => {
    it("gives the rows of a statement", async () => {
        const db = connectPostgres("postgres://test");
        expect(await db.query("SELECT 1")).toEqual([{ text: "SELECT 1" }]);
        await db.close();
    });

    it("commits a transaction that resolves, rolls back one that throws, and releases its client", async () => {
        const db = connectPostgres("postgres://test");
        seen.length = 0;
        expect(await db.transaction((tx) => tx.query("INSERT 1"))).toEqual([{ text: "INSERT 1" }]);
        await expect(
            db.transaction(async (tx) => {
                await tx.query("INSERT 2");
                throw new Error("refused");
            }),
        ).rejects.toThrow("refused");
        expect(seen).toEqual(["BEGIN", "INSERT 1", "COMMIT", "BEGIN", "INSERT 2", "ROLLBACK"]);
        expect(client.release).toHaveBeenCalledTimes(2);
    });
});
