import { describe, expect, it } from "vitest";
import { ApiError, DisplayNameSchema, readApiDocument, safeReturnPath } from "../src/index.ts";

describe("DisplayNameSchema", () => {
    it("takes letters of any script, digits, spaces, _ and -, trimmed", () => {
        for (const name of ["Alice", "Zoë 2", "李小龍", "sky_war-1", "  Bob  "]) {
            expect(DisplayNameSchema.safeParse(name).success, name).toBe(true);
        }
        expect(DisplayNameSchema.parse("  Bob  ")).toBe("Bob");
    });

    it("refuses names too short or too long, other signs, and double spaces", () => {
        for (const name of ["ab", "a".repeat(21), "<b>", "a@b.c", "Al  ice", "", "   "]) {
            expect(DisplayNameSchema.safeParse(name).success, name).toBe(false);
        }
    });
});

describe("safeReturnPath", () => {
    it("keeps a path of the site, and sends anything else home", () => {
        expect(safeReturnPath("/settings?x=1")).toBe("/settings?x=1");
        for (const raw of ["//evil.test/", "/\\evil.test", "https://evil.test/", "settings", null, 3]) {
            expect(safeReturnPath(raw), String(raw)).toBe("/");
        }
    });
});

describe("readApiDocument", () => {
    const ok = { ok: true, status: 200, statusText: "OK" };

    it("gives the primary data", () => {
        expect(readApiDocument(ok, { data: { id: "1" } })).toEqual({ id: "1" });
    });

    it("throws the first error of the document", () => {
        const doc = { errors: [{ status: "409", title: "Name taken", detail: "Taken" }, { title: "other" }] };
        const error = (() => {
            try {
                readApiDocument({ ok: false, status: 409, statusText: "Conflict" }, doc);
            } catch (e) {
                return e;
            }
        })();
        expect(error).toBeInstanceOf(ApiError);
        expect(error).toMatchObject({ status: 409, title: "Name taken", message: "Taken" });
    });

    it("throws on a failed status with no document", () => {
        expect(() => readApiDocument({ ok: false, status: 502, statusText: "Bad Gateway" }, null)).toThrow(
            "Request failed with status 502",
        );
    });
});
