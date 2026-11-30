import { ref, computed, watch, defineComponent } from "vue";
import type { PropType } from "vue";
import { t } from "../../core/i18n";
import draggable from "vuedraggable";
import {
    DEFAULT_COLUMN_ORDER,
    NAME_COLUMN_KEY,
    toggleableColumnsFor,
} from "../../core/utils/tableColumns";
import type { ColumnDef } from "../../core/utils/tableColumns";
import { isPackageError } from "../../core/types";
import type { DependencyListId, DependencyRow, SortDirection } from "../../core/types";
import {
    filterRowsByName,
    fmtStaleNote,
    sortDependencies,
} from "../../core/utils/format/dependencyRowFormatting";
import {
    filterRowsByHealth,
    healthFiltersWithoutColumns,
} from "../../core/utils/health/healthFilters";
import type { HealthFilters } from "../../core/utils/health/healthFilters";
import { isRowRetryable } from "../utils/packageJsonHistory";
import Tooltip from "./Tooltip.vue";
import SortIndicator from "./SortIndicator.vue";
import DependencyCell from "./DependencyCell.vue";
import { COLUMN_ICONS } from "./icons/columnIcons";
import IconArrowDown from "./icons/IconArrowDown.vue";
import IconEye from "./icons/IconEye.vue";
import IconGrip from "./icons/IconGrip.vue";
import IconReload from "./icons/IconReload.vue";
import TextWrapped from "./TextWrapped.vue";

/** Name and actions columns lead every row, ahead of the draggable data columns. */
const LEADING_COLUMN_COUNT = 2;

export default defineComponent({
    components: {
        draggable,
        Tooltip,
        SortIndicator,
        DependencyCell,
        IconArrowDown,
        IconEye,
        IconGrip,
        IconReload,
        TextWrapped,
    },
    props: {
        dependencies: {
            type: Array as PropType<DependencyRow[]>,
            required: true,
        },

        /** Visible column keys in display order. Labels and cell rendering stay in this component. */
        columns: {
            type: Array as PropType<readonly string[]>,
            default: () => DEFAULT_COLUMN_ORDER,
        },
        searchQuery: {
            type: String,
            default: "",
        },
        healthFilters: {
            type: Object as PropType<HealthFilters>,
            default: () => ({}),
        },

        /** Which list the rows come from; dev dependencies skip the bundle size filter. */
        listId: {
            type: String as PropType<DependencyListId>,
            default: "deps",
        },

        /** Abbreviate multi-word labels ("Version Date" -> "VD"); the full label shows as a tooltip. */
        shrinkLabels: {
            type: Boolean,
            default: false,
        },
        isLoading: {
            type: Boolean,
            default: false,
        },

        /** True while a retry runs; disables every row's reload button. */
        isRetrying: {
            type: Boolean,
            default: false,
        },

        /** Column keys whose data is loading; their cells show a loading icon over the old rows. */
        pendingColumns: {
            type: Set as PropType<ReadonlySet<string>>,
            default: () => new Set(),
        },
    },
    emits: ["load-package", "reorder-columns", "open-source-tree", "select-package", "retry-row"],
    setup(props, { emit }) {
        const nameMatchedDependencies = computed(() =>
            filterRowsByName(props.dependencies, props.searchQuery),
        );

        // Rows still lack a pending column's data, so filters reading it wait for the fetch.
        const appliedHealthFilters = computed(() =>
            healthFiltersWithoutColumns(props.healthFilters, (key) =>
                props.pendingColumns.has(key),
            ),
        );
        const filteredDependencies = computed(() =>
            filterRowsByHealth(
                nameMatchedDependencies.value,
                appliedHealthFilters.value,
                new Date(),
                props.listId,
            ),
        );

        // Health filters, not the search, emptied the table.
        const isEmptiedByHealthFilters = computed(
            () =>
                nameMatchedDependencies.value.length > 0 && filteredDependencies.value.length === 0,
        );

        function labelFor(col: ColumnDef) {
            return props.shrinkLabels ? col.abbreviation : col.label;
        }

        function titleFor(col: ColumnDef) {
            const label = labelFor(col);
            return label !== col.label ? col.label : undefined;
        }

        const orderedVisibleColumns = computed(() => toggleableColumnsFor(props.columns));

        // vuedraggable needs a locally-mutable array to splice as the user drags -
        // it can't splice a computed or a prop directly. Kept in sync with the true
        // (prop-driven) order via the watchers below.
        const draggableColumns = ref([...orderedVisibleColumns.value]);

        function sameKeyOrder(a: ColumnDef[], b: ColumnDef[]) {
            return a.length === b.length && a.every((col, i) => col.key === b[i].key);
        }

        // Resync when the true order/visibility changes for a reason other than a
        // drag on this table instance - a column was hidden/shown, or the sibling
        // Deps/Dev Deps table reordered columns and it flowed back down through the
        // shared App-level state.
        watch(orderedVisibleColumns, (next) => {
            if (!sameKeyOrder(draggableColumns.value, next)) {
                draggableColumns.value = [...next];
            }
        });

        // After a drop, emit the new visible-column order upward. deep: true
        // because vuedraggable mutates draggableColumns in place via splice,
        // which a shallow watch would miss. Merging this back into the full
        // persisted order (so hidden columns keep their own slot) is the
        // parent's job, not this component's.
        watch(
            draggableColumns,
            (cols) => {
                const newOrder = cols.map((c) => c.key);
                if (newOrder.join() !== props.columns.join()) {
                    emit("reorder-columns", newOrder);
                }
            },
            { deep: true },
        );

        const sortKey = ref<string | null>(null);
        const sortDir = ref<SortDirection>("asc");

        function toggleSort(key: string) {
            if (sortKey.value === key) {
                sortDir.value = sortDir.value === "asc" ? "desc" : "asc";
                return;
            }
            sortKey.value = key;
            sortDir.value = "asc";
        }

        function sortDirectionFor(key: string) {
            return sortKey.value === key ? sortDir.value : null;
        }

        // A hidden column must not keep ordering rows: nothing shows that sort.
        const visibleSortKey = computed(() => {
            const key = sortKey.value;
            return key === NAME_COLUMN_KEY || props.columns.includes(key ?? "") ? key : null;
        });

        const sortedDependencies = computed(() =>
            sortDependencies(filteredDependencies.value, visibleSortKey.value, sortDir.value),
        );

        return {
            t,
            COLUMN_ICONS,
            NAME_COLUMN_KEY,
            LEADING_COLUMN_COUNT,
            fmtStaleNote,
            isPackageError,
            isRowRetryable,
            labelFor,
            titleFor,
            orderedVisibleColumns,
            draggableColumns,
            toggleSort,
            sortDirectionFor,
            sortedDependencies,
            isEmptiedByHealthFilters,
        };
    },
});
