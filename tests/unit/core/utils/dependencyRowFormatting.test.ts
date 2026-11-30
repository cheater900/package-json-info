import { describe, it, expect } from "vitest";
import {
    fmtDate,
    fmtIsoDate,
    fmtList,
    fmtOutdated,
    fmtHealth,
    fmtLicense,
    fmtBundleSize,
    formatCell,
    compareValues,
    sortDependencies,
    filterRowsByName,
    fmtStaleNote,
} from "../../../../src/core/utils/format/dependencyRowFormatting";
import { MISSING_VALUE } from "../../../../src/core/constants";
import { t } from "../../../../src/core/i18n";
import { fullDependency } from "../../../fixtures/dependencies";

describe("formatters", () => {
    it.each([
        ['fmtDate("not a date")', () => fmtDate("not a date")],
        ["fmtDate(null)", () => fmtDate(null)],
        ["fmtDate(undefined)", () => fmtDate(undefined)],
        ['fmtDate("")', () => fmtDate("")],
        ['fmtIsoDate("not a date")', () => fmtIsoDate("not a date")],
        ["fmtIsoDate(42)", () => fmtIsoDate(42)],
        ["fmtIsoDate(null)", () => fmtIsoDate(null)],
        ['fmtIsoDate("")', () => fmtIsoDate("")],
        ["fmtList([])", () => fmtList([])],
        ["fmtList(null)", () => fmtList(null)],
        ["fmtList(undefined)", () => fmtList(undefined)],
        ["fmtOutdated(null)", () => fmtOutdated(null)],
        ["fmtOutdated(undefined)", () => fmtOutdated(undefined)],
        ["fmtHealth(null)", () => fmtHealth(null)],
        ["fmtHealth(undefined)", () => fmtHealth(undefined)],
        ["fmtBundleSize(null)", () => fmtBundleSize(null)],
        ["fmtBundleSize(undefined)", () => fmtBundleSize(undefined)],
    ])("%s returns MISSING_VALUE", (_call, format) => {
        expect(format()).toBe(MISSING_VALUE);
    });

    it.each([
        ["fmtIsoDate", () => fmtIsoDate("2024-01-01T23:30:00.000-02:00"), "2024-01-02"],
        ["fmtList", () => fmtList(["a", "b"]), "a, b"],
        ["fmtOutdated", () => fmtOutdated(true), "Yes"],
        ["fmtOutdated", () => fmtOutdated(false), "No"],
        ["fmtLicense", () => fmtLicense("MIT"), "MIT"],
        ["fmtLicense", () => fmtLicense("GPL-3.0"), "GPL-3.0 ⚠"],
        ["fmtLicense", () => fmtLicense(null), "- ⚠"],
        ["fmtHealth", () => fmtHealth(82), "82 good"],
        ["fmtHealth", () => fmtHealth(55), "55 fair"],
        ["fmtHealth", () => fmtHealth(0), "0 poor"],
        ["fmtBundleSize", () => fmtBundleSize(15360), "15.0 KB"],
    ])("%s formats value as %j", (_name, format, expected) => {
        expect(format()).toBe(expected);
    });

    it("fmtDate drops weekday of local date", () => {
        expect(fmtDate("2024-01-01T00:00:00.000Z")).toBe(
            new Date("2024-01-01T00:00:00.000Z").toDateString().slice(4),
        );
    });
});

describe("fmtStaleNote", () => {
    it.each([
        ["live row", fullDependency],
        ["error row", { name: "x", version: "1.0.0", error: "boom" }],
    ])("returns empty text for %s", (_case, row) => {
        expect(fmtStaleNote(row)).toBe("");
    });

    it("names save date of stale row", () => {
        const staleSince = "2024-01-01T00:00:00.000Z";

        expect(fmtStaleNote({ ...fullDependency, staleSince })).toBe(
            t("table.staleNote", { date: fmtDate(staleSince) }),
        );
    });
});

describe("formatCell", () => {
    it("uses column formatter if present", () => {
        expect(formatCell("license", { license: "MIT" })).toBe("MIT");
        expect(formatCell("isOutdated", { isOutdated: true })).toBe("Yes");
        expect(formatCell("healthScore", { healthScore: 82 })).toBe("82 good");
    });

    it("falls back to raw value for column without formatter", () => {
        expect(formatCell("version", { version: "1.2.0" })).toBe("1.2.0");
    });

    it("falls back to '-' for missing value without formatter", () => {
        expect(formatCell("version", { version: null })).toBe("-");
        expect(formatCell("weeklyDownloads", {})).toBe("-");
    });
});

describe("compareValues", () => {
    it("sorts strings ascending and descending", () => {
        expect(compareValues("a", "b", "asc")).toBeLessThan(0);
        expect(compareValues("a", "b", "desc")).toBeGreaterThan(0);
    });

    it("sorts numbers ascending and descending", () => {
        expect(compareValues(1, 2, "asc")).toBeLessThan(0);
        expect(compareValues(1, 2, "desc")).toBeGreaterThan(0);
    });

    it("sorts missing values last for any direction", () => {
        expect(compareValues(null, 1, "asc")).toBeGreaterThan(0);
        expect(compareValues(null, 1, "desc")).toBeGreaterThan(0);
        expect(compareValues(1, null, "asc")).toBeLessThan(0);
        expect(compareValues(1, null, "desc")).toBeLessThan(0);
    });

    it("treats two missing values as equal", () => {
        expect(compareValues(null, undefined, "asc")).toBe(0);
    });
});

describe("sortDependencies", () => {
    const a = { name: "aaa", weeklyDownloads: 100, gitStars: 5 };
    const b = { name: "bbb", weeklyDownloads: 300, gitStars: null };
    const c = { name: "ccc", weeklyDownloads: 200, gitStars: 15 };

    it("returns input unchanged for falsy sortKey", () => {
        const input = [c, a, b];
        expect(sortDependencies(input, null, "asc")).toBe(input);
    });

    it("sorts ascending by key", () => {
        expect(sortDependencies([c, a, b], "weeklyDownloads", "asc")).toEqual([a, c, b]);
    });

    it("sorts descending by key", () => {
        expect(sortDependencies([c, a, b], "weeklyDownloads", "desc")).toEqual([b, c, a]);
    });

    it("keeps missing values last for any direction", () => {
        expect(sortDependencies([a, b, c], "gitStars", "asc")).toEqual([a, c, b]);
        expect(sortDependencies([a, b, c], "gitStars", "desc")).toEqual([c, a, b]);
    });

    it("keeps input array unmutated", () => {
        const input = [c, a, b];
        sortDependencies(input, "weeklyDownloads", "asc");
        expect(input).toEqual([c, a, b]);
    });
});

describe("filterRowsByName", () => {
    const rows = [{ name: "Vue" }, { name: "vite" }, { name: "zod" }];

    it("keeps same array for blank query", () => {
        expect(filterRowsByName(rows, "  ")).toBe(rows);
    });

    it("matches name substring case-insensitive, trims query", () => {
        expect(filterRowsByName(rows, " V ")).toEqual([{ name: "Vue" }, { name: "vite" }]);
    });
});
