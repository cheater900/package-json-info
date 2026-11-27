import { describe, it, expect, beforeEach, vi } from "vitest";
import {
    loadVisibleColumns,
    saveVisibleColumns,
    loadColumnOrder,
    saveColumnOrder,
    loadShrinkColumnLabels,
    saveShrinkColumnLabels,
} from "../../../../src/app/utils/columnPreferencesStorage";
import {
    DEFAULT_VISIBLE_COLUMNS,
    DEFAULT_COLUMN_ORDER,
    TOGGLEABLE_COLUMNS,
} from "../../../../src/core/utils/tableColumns";
import {
    STORAGE_KEY_VISIBLE_COLUMNS,
    STORAGE_KEY_COLUMN_ORDER,
    STORAGE_KEY_SHRINK_LABELS,
} from "../../../../src/app/constants";

beforeEach(() => {
    localStorage.clear();
});

const LOADERS = [
    {
        name: "loadVisibleColumns",
        load: loadVisibleColumns,
        key: STORAGE_KEY_VISIBLE_COLUMNS,
        fallback: new Set(DEFAULT_VISIBLE_COLUMNS),
        wrongTypeValue: { not: "an array" },
    },
    {
        name: "loadColumnOrder",
        load: loadColumnOrder,
        key: STORAGE_KEY_COLUMN_ORDER,
        fallback: [...DEFAULT_COLUMN_ORDER],
        wrongTypeValue: { not: "an array" },
    },
    {
        name: "loadShrinkColumnLabels",
        load: loadShrinkColumnLabels,
        key: STORAGE_KEY_SHRINK_LABELS,
        fallback: false,
        wrongTypeValue: "true",
    },
];

const SAVERS = [
    { name: "saveVisibleColumns", save: () => saveVisibleColumns(new Set(["license"])) },
    { name: "saveColumnOrder", save: () => saveColumnOrder([TOGGLEABLE_COLUMNS[0].key]) },
    { name: "saveShrinkColumnLabels", save: () => saveShrinkColumnLabels(true) },
];

describe.each(LOADERS)("$name fallback", ({ load, key, fallback, wrongTypeValue }) => {
    it("returns default for empty storage", () => {
        expect(load()).toEqual(fallback);
    });

    it("returns default for invalid stored JSON", () => {
        localStorage.setItem(key, "{not valid json");

        expect(load()).toEqual(fallback);
    });

    it("returns default for stored value of wrong type", () => {
        localStorage.setItem(key, JSON.stringify(wrongTypeValue));

        expect(load()).toEqual(fallback);
    });

    it("returns default on localStorage.getItem throw", () => {
        vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
            throw new Error("storage disabled");
        });

        expect(load()).toEqual(fallback);
    });
});

it.each(SAVERS)("$name survives localStorage.setItem throw", ({ save }) => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("quota exceeded");
    });

    expect(save).not.toThrow();
});

describe("loadVisibleColumns", () => {
    it("returns saved set", () => {
        localStorage.setItem(
            STORAGE_KEY_VISIBLE_COLUMNS,
            JSON.stringify(["license", "sourceCode"]),
        );

        expect(loadVisibleColumns()).toEqual(new Set(["license", "sourceCode"]));
    });

    it("drops keys of removed toggleable columns", () => {
        localStorage.setItem(
            STORAGE_KEY_VISIBLE_COLUMNS,
            JSON.stringify(["license", "sourceCode", "some-removed-column", "name", 42, null]),
        );

        expect(loadVisibleColumns()).toEqual(new Set(["license", "sourceCode"]));
    });

    it("falls back to defaults for empty stored set", () => {
        localStorage.setItem(STORAGE_KEY_VISIBLE_COLUMNS, JSON.stringify([]));

        expect(loadVisibleColumns()).toEqual(new Set(DEFAULT_VISIBLE_COLUMNS));
    });

    it("keeps stored set with one visible column", () => {
        const oneKey = [TOGGLEABLE_COLUMNS[0].key];
        localStorage.setItem(STORAGE_KEY_VISIBLE_COLUMNS, JSON.stringify(oneKey));

        expect(loadVisibleColumns()).toEqual(new Set(oneKey));
    });
});

describe("saveVisibleColumns", () => {
    it("persists set as JSON array", () => {
        saveVisibleColumns(new Set(["license", "sourceCode"]));

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY_VISIBLE_COLUMNS)!)).toEqual([
            "license",
            "sourceCode",
        ]);
    });

    it("round-trips through loadVisibleColumns", () => {
        const twoKeys = [TOGGLEABLE_COLUMNS[0].key, TOGGLEABLE_COLUMNS[1].key];
        saveVisibleColumns(new Set(twoKeys));

        expect(loadVisibleColumns()).toEqual(new Set(twoKeys));
    });
});

describe("loadColumnOrder", () => {
    it("returns saved full permutation unchanged", () => {
        const order = TOGGLEABLE_COLUMNS.map((c) => c.key).reverse();
        localStorage.setItem(STORAGE_KEY_COLUMN_ORDER, JSON.stringify(order));

        expect(loadColumnOrder()).toEqual(order);
    });

    it("drops keys of removed toggleable columns", () => {
        const validOrder = TOGGLEABLE_COLUMNS.map((c) => c.key).reverse();
        const order = [validOrder[0], "some-removed-column", ...validOrder.slice(1)];
        localStorage.setItem(STORAGE_KEY_COLUMN_ORDER, JSON.stringify(order));

        expect(loadColumnOrder()).toEqual(validOrder);
    });

    it("appends valid column missing from stored order", () => {
        const order = TOGGLEABLE_COLUMNS.slice(1).map((c) => c.key);
        localStorage.setItem(STORAGE_KEY_COLUMN_ORDER, JSON.stringify(order));

        expect(loadColumnOrder()).toEqual([...order, TOGGLEABLE_COLUMNS[0].key]);
    });
});

describe("saveColumnOrder", () => {
    it("persists order as JSON array", () => {
        const order = [TOGGLEABLE_COLUMNS[1].key, TOGGLEABLE_COLUMNS[0].key];
        saveColumnOrder(order);

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY_COLUMN_ORDER)!)).toEqual(order);
    });

    it("round-trips full permutation through loadColumnOrder", () => {
        const order = TOGGLEABLE_COLUMNS.map((c) => c.key).reverse();
        saveColumnOrder(order);

        expect(loadColumnOrder()).toEqual(order);
    });
});

describe("loadShrinkColumnLabels", () => {
    it("returns true for saved true", () => {
        localStorage.setItem(STORAGE_KEY_SHRINK_LABELS, JSON.stringify(true));

        expect(loadShrinkColumnLabels()).toBe(true);
    });

    it("returns false for saved false", () => {
        localStorage.setItem(STORAGE_KEY_SHRINK_LABELS, JSON.stringify(false));

        expect(loadShrinkColumnLabels()).toBe(false);
    });
});

describe("saveShrinkColumnLabels", () => {
    it("persists true as JSON boolean", () => {
        saveShrinkColumnLabels(true);

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY_SHRINK_LABELS)!)).toBe(true);
    });

    it("round-trips through loadShrinkColumnLabels", () => {
        saveShrinkColumnLabels(true);

        expect(loadShrinkColumnLabels()).toBe(true);
    });
});
