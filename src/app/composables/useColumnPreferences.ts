import { ref, computed, watch, onScopeDispose } from "vue";
import {
    toggleColumnVisibility,
    TOGGLEABLE_COLUMNS,
    isColumnVisible,
    orderColumns,
    mergeColumnOrder,
} from "../../core/utils/tableColumns";
import {
    loadVisibleColumns,
    saveVisibleColumns,
    loadColumnOrder,
    saveColumnOrder,
    loadShrinkColumnLabels,
    saveShrinkColumnLabels,
} from "../utils/columnPreferencesStorage";
import {
    STORAGE_KEY_COLUMN_ORDER,
    STORAGE_KEY_SHRINK_LABELS,
    STORAGE_KEY_VISIBLE_COLUMNS,
} from "../constants";

/**
 * Owns everything about which dependency-table columns are visible, in what
 * order, and how their labels render (full name vs. abbreviated) - each
 * persisted to localStorage on change, and shared globally across the
 * Deps/Dev Deps tables and the Columns panel. A change saved in another tab
 * gets taken over, so this tab's next save cannot undo it.
 */
export function useColumnPreferences() {
    const visibleColumns = ref(loadVisibleColumns());
    const columnOrder = ref(loadColumnOrder());
    const shrinkColumnLabels = ref(loadShrinkColumnLabels());
    watch(visibleColumns, saveVisibleColumns, { deep: true });
    watch(columnOrder, saveColumnOrder, { deep: true });
    watch(shrinkColumnLabels, saveShrinkColumnLabels);

    /** A null key means another tab cleared all storage. */
    function takeOverOtherTabChange(event: StorageEvent) {
        if (event.key === STORAGE_KEY_VISIBLE_COLUMNS || event.key === null) {
            visibleColumns.value = loadVisibleColumns();
        }
        if (event.key === STORAGE_KEY_COLUMN_ORDER || event.key === null) {
            columnOrder.value = loadColumnOrder();
        }
        if (event.key === STORAGE_KEY_SHRINK_LABELS || event.key === null) {
            shrinkColumnLabels.value = loadShrinkColumnLabels();
        }
    }
    window.addEventListener("storage", takeOverOtherTabChange);
    onScopeDispose(() => window.removeEventListener("storage", takeOverOtherTabChange));

    function toggleColumn(key: string) {
        visibleColumns.value = toggleColumnVisibility(visibleColumns.value, key);
    }

    /** Makes `keys` visible; never hides a column. Unchanged visibility keeps the same set. */
    function showColumns(keys: readonly string[]) {
        const hidden = keys.filter((key) => !isColumnVisible(visibleColumns.value, key));
        if (hidden.length === 0) {
            return;
        }
        visibleColumns.value = new Set([...visibleColumns.value, ...hidden]);
    }

    function reorderColumns(newVisibleOrder: string[]) {
        columnOrder.value = mergeColumnOrder(columnOrder.value, newVisibleOrder);
    }

    const visibleColumnKeys = computed(() =>
        orderColumns(columnOrder.value, TOGGLEABLE_COLUMNS)
            .filter((c) => isColumnVisible(visibleColumns.value, c.key))
            .map((c) => c.key),
    );

    return {
        visibleColumns,
        columnOrder,
        shrinkColumnLabels,
        visibleColumnKeys,
        toggleColumn,
        showColumns,
        reorderColumns,
    };
}
