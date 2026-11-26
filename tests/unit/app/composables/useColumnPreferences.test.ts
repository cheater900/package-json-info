import { describe, it, expect, beforeEach } from "vitest";
import { effectScope, nextTick } from "vue";
import { useColumnPreferences } from "../../../../src/app/composables/useColumnPreferences";
import {
    TOGGLEABLE_COLUMNS,
    DEFAULT_VISIBLE_COLUMNS,
} from "../../../../src/core/utils/tableColumns";
import {
    STORAGE_KEY_VISIBLE_COLUMNS,
    STORAGE_KEY_COLUMN_ORDER,
    STORAGE_KEY_SHRINK_LABELS,
} from "../../../../src/app/constants";

beforeEach(() => {
    localStorage.clear();
});

describe("preferences saved in other tab", () => {
    it.each([
        ["visibleColumns", STORAGE_KEY_VISIBLE_COLUMNS],
        ["columnOrder", STORAGE_KEY_COLUMN_ORDER],
        ["shrinkColumnLabels", STORAGE_KEY_SHRINK_LABELS],
        ["all on storage clear", null],
    ])("takes over %s", (_label, key) => {
        const preferences = useColumnPreferences();
        const visible = [...DEFAULT_VISIBLE_COLUMNS, "vulnerabilityCount"];
        const order = TOGGLEABLE_COLUMNS.map((c) => c.key).reverse();
        localStorage.setItem(STORAGE_KEY_VISIBLE_COLUMNS, JSON.stringify(visible));
        localStorage.setItem(STORAGE_KEY_COLUMN_ORDER, JSON.stringify(order));
        localStorage.setItem(STORAGE_KEY_SHRINK_LABELS, "true");

        window.dispatchEvent(new StorageEvent("storage", { key }));

        const isTaken = (storageKey: string) => key === storageKey || key === null;
        expect(preferences.visibleColumns.value.has("vulnerabilityCount")).toBe(
            isTaken(STORAGE_KEY_VISIBLE_COLUMNS),
        );
        expect(preferences.columnOrder.value[0]).toBe(
            isTaken(STORAGE_KEY_COLUMN_ORDER) ? order[0] : TOGGLEABLE_COLUMNS[0].key,
        );
        expect(preferences.shrinkColumnLabels.value).toBe(isTaken(STORAGE_KEY_SHRINK_LABELS));
    });

    it("stops listening once scope stops", () => {
        const scope = effectScope();
        const preferences = scope.run(() => useColumnPreferences())!;
        scope.stop();
        localStorage.setItem(STORAGE_KEY_SHRINK_LABELS, "true");

        window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY_SHRINK_LABELS }));

        expect(preferences.shrinkColumnLabels.value).toBe(false);
    });
});

describe("initial state", () => {
    it("loads visibleColumns, columnOrder, shrinkColumnLabels from localStorage defaults", () => {
        const { visibleColumns, columnOrder, shrinkColumnLabels } = useColumnPreferences();

        expect(visibleColumns.value).toEqual(new Set(DEFAULT_VISIBLE_COLUMNS));
        expect(columnOrder.value).toEqual(TOGGLEABLE_COLUMNS.map((c) => c.key));
        expect(shrinkColumnLabels.value).toBe(false);
    });
});

describe("preferences saved before healthScore column", () => {
    beforeEach(() => {
        const keysBeforeHealth = TOGGLEABLE_COLUMNS.map((c) => c.key).filter(
            (key) => key !== "healthScore",
        );
        localStorage.setItem(STORAGE_KEY_VISIBLE_COLUMNS, JSON.stringify(keysBeforeHealth));
        localStorage.setItem(STORAGE_KEY_COLUMN_ORDER, JSON.stringify(keysBeforeHealth));
    });

    it("keeps healthScore hidden, appends it to order end", () => {
        const { visibleColumns, columnOrder, visibleColumnKeys } = useColumnPreferences();

        expect(visibleColumns.value.has("healthScore")).toBe(false);
        expect(visibleColumnKeys.value).not.toContain("healthScore");
        expect(columnOrder.value.at(-1)).toBe("healthScore");
    });

    it("shows healthScore as last column once toggled on", () => {
        const { visibleColumnKeys, toggleColumn } = useColumnPreferences();

        toggleColumn("healthScore");

        expect(visibleColumnKeys.value.at(-1)).toBe("healthScore");
    });
});

describe("showColumns", () => {
    it("adds hidden columns, keeps visible ones", () => {
        const { visibleColumns, showColumns } = useColumnPreferences();
        const before = new Set(visibleColumns.value);

        showColumns(["maintainers", "bundleSizeGzip", ...before]);

        expect(visibleColumns.value).toEqual(new Set([...before, "maintainers", "bundleSizeGzip"]));
    });

    it("keeps same set when every key visible", () => {
        const { visibleColumns, showColumns } = useColumnPreferences();
        const before = visibleColumns.value;

        showColumns(["name", ...before]);

        expect(visibleColumns.value).toBe(before);
        expect(visibleColumns.value.has("name")).toBe(false);
    });
});

describe("toggleColumn", () => {
    it("shows hidden column", () => {
        const { visibleColumns, toggleColumn } = useColumnPreferences();

        toggleColumn("maintainers");

        expect(visibleColumns.value.has("maintainers")).toBe(true);
    });

    it("persists change to localStorage on toggle", async () => {
        const { toggleColumn } = useColumnPreferences();

        toggleColumn("maintainers");
        await nextTick();

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY_VISIBLE_COLUMNS)!)).toContain(
            "maintainers",
        );
    });
});

describe("reorderColumns", () => {
    it("reorders visible columns, keeps hidden columns in own slots", () => {
        const { columnOrder, reorderColumns } = useColumnPreferences();
        const visibleOrder = columnOrder.value.filter((key) => DEFAULT_VISIBLE_COLUMNS.has(key));
        const reversedVisible = [...visibleOrder].reverse();

        reorderColumns(reversedVisible);

        expect(columnOrder.value.filter((key) => DEFAULT_VISIBLE_COLUMNS.has(key))).toEqual(
            reversedVisible,
        );
        expect(columnOrder.value.filter((key) => !DEFAULT_VISIBLE_COLUMNS.has(key))).toEqual(
            TOGGLEABLE_COLUMNS.map((c) => c.key).filter((key) => !DEFAULT_VISIBLE_COLUMNS.has(key)),
        );
    });

    it("persists new order to localStorage", async () => {
        const { columnOrder, reorderColumns } = useColumnPreferences();
        const visibleOrder = columnOrder.value.filter((key) => DEFAULT_VISIBLE_COLUMNS.has(key));
        const reversedVisible = [...visibleOrder].reverse();

        reorderColumns(reversedVisible);
        await nextTick();

        const stored = JSON.parse(localStorage.getItem(STORAGE_KEY_COLUMN_ORDER)!);
        expect(stored.filter((key: string) => DEFAULT_VISIBLE_COLUMNS.has(key))).toEqual(
            reversedVisible,
        );
    });
});

describe("visibleColumnKeys", () => {
    it("returns visible toggleable columns only, in columnOrder", () => {
        const { visibleColumnKeys } = useColumnPreferences();

        expect(visibleColumnKeys.value).toEqual(
            TOGGLEABLE_COLUMNS.map((c) => c.key).filter((key) => DEFAULT_VISIBLE_COLUMNS.has(key)),
        );
    });

    it("updates on hidden column toggled visible", () => {
        const { visibleColumnKeys, toggleColumn } = useColumnPreferences();
        expect(visibleColumnKeys.value).not.toContain("maintainers");

        toggleColumn("maintainers");

        expect(visibleColumnKeys.value).toContain("maintainers");
    });
});

describe("shrinkColumnLabels", () => {
    it("persists change to localStorage", async () => {
        const { shrinkColumnLabels } = useColumnPreferences();

        shrinkColumnLabels.value = true;
        await nextTick();

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY_SHRINK_LABELS)!)).toBe(true);
    });
});
