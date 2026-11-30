import { ref, shallowRef, computed, watch, defineComponent } from "vue";
import type { PropType } from "vue";
import { t } from "../../core/i18n";
import { COLUMN_ICONS } from "./icons/columnIcons";
import { EXPORTERS } from "../../core/export";
import { buildExportDocument, exportFileBaseName } from "../../core/export/buildExportDocument";
import { useExportLock } from "../composables/useExportLock";
import { loadTablesWithRows } from "../utils/tableRows";
import type { LoadRows, TableRef } from "../utils/tableRows";
import { TOGGLEABLE_COLUMNS, isDataColumn, orderColumns } from "../../core/utils/tableColumns";
import type { DependencyListId, DependencyTable } from "../../core/types";
import IconDownload from "./icons/IconDownload.vue";

/**
 * Export form: pick tables, columns and format, then download. Each pick
 * reloads the chosen tables' rows through `loadRows`, which fetches columns
 * the tables never loaded; Download waits for it. Every row is exported,
 * whatever the table search shows.
 */
export default defineComponent({
    components: { IconDownload },
    props: {
        tables: {
            type: Array as PropType<TableRef[]>,
            required: true,
        },

        /** Tables checked when the dialog opens. */
        initialTableIds: {
            type: Array as PropType<readonly DependencyListId[]>,
            required: true,
        },

        /** Full persisted column order, hidden columns included. */
        columnOrder: {
            type: Array as PropType<readonly string[]>,
            required: true,
        },

        /** Columns checked when the dialog opens. */
        initialColumns: {
            type: Array as PropType<readonly string[]>,
            required: true,
        },

        /** Columns the tables already hold data for. */
        fetchedColumns: {
            type: Set as PropType<ReadonlySet<string>>,
            required: true,
        },
        title: {
            type: String,
            required: true,
        },

        /** Rows of one table holding every column in `columns`; null when stale. */
        loadRows: {
            type: Function as PropType<LoadRows>,
            required: true,
        },
    },
    emits: ["close"],
    setup(props, { emit }) {
        // Name is always exported, so it is not listed.
        const columnOptions = computed(() =>
            orderColumns(props.columnOrder, TOGGLEABLE_COLUMNS).filter(isDataColumn),
        );
        const selectedTableIds = ref<DependencyListId[]>([...props.initialTableIds]);
        const selectedColumnKeys = ref<string[]>(
            columnOptions.value
                .filter((c) => props.initialColumns.includes(c.key))
                .map((c) => c.key),
        );
        const selectedColumns = computed(() =>
            columnOptions.value.filter((c) => selectedColumnKeys.value.includes(c.key)),
        );
        const formatId = ref(EXPORTERS[0].id);

        // Selected tables with rows for the selected columns; null until loaded.
        const loadedTables = shallowRef<DependencyTable[] | null>(null);
        const isLoading = ref(false);
        const { isExporting, hasFailed, exportFile } = useExportLock();

        // Latest load started. A slower, older load must not overwrite a newer selection.
        let latestLoad = Symbol();
        const canDownload = computed(
            () =>
                selectedTableIds.value.length > 0 &&
                loadedTables.value !== null &&
                !isLoading.value &&
                !isExporting.value,
        );

        function isColumnLoading(key: string) {
            return (
                isLoading.value &&
                selectedColumnKeys.value.includes(key) &&
                !props.fetchedColumns.has(key)
            );
        }

        async function loadSelectedRows() {
            const load = Symbol();
            latestLoad = load;
            const tables = props.tables.filter((table) =>
                selectedTableIds.value.includes(table.id),
            );
            isLoading.value = true;
            const loaded = await loadTablesWithRows(
                tables,
                new Set(selectedColumnKeys.value),
                props.loadRows,
            );
            if (latestLoad !== load) {
                return;
            }
            isLoading.value = false;
            loadedTables.value = loaded;
        }

        watch([selectedTableIds, selectedColumnKeys], loadSelectedRows, { immediate: true });

        async function download() {
            const tables = loadedTables.value;
            if (!tables || !canDownload.value) {
                return;
            }
            const exporter = EXPORTERS.find((e) => e.id === formatId.value)!;
            const columnKeys = selectedColumns.value.map((c) => c.key);
            const isSaved = await exportFile(
                () => exporter.render(buildExportDocument(props.title, tables, columnKeys)),
                `${exportFileBaseName(props.title)}.${exporter.extension}`,
            );
            if (isSaved) {
                emit("close");
            }
        }

        return {
            COLUMN_ICONS,
            t,
            EXPORTERS,
            columnOptions,
            selectedTableIds,
            selectedColumnKeys,
            formatId,
            hasFailed,
            canDownload,
            isColumnLoading,
            download,
        };
    },
});
