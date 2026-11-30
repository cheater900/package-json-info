import { ref, computed, useId, defineComponent, nextTick, watch } from "vue";
import type { Component } from "vue";
import { useColumnPreferences } from "./composables/useColumnPreferences";
import { usePackageJsonHistory } from "./composables/usePackageJsonHistory";
import { usePackageJsonSources } from "./composables/usePackageJsonSources";
import { useShareState } from "./composables/useShareState";
import DependenciesTable from "./components/DependenciesTable.vue";
import ColumnVisibilityPanel from "./components/ColumnVisibilityPanel.vue";
import Modal from "./components/Modal.vue";
import Accordion from "./components/Accordion.vue";
import CollapseTransition from "./components/CollapseTransition.vue";
import SourceTreeBrowser from "./components/SourceTreeBrowser.vue";
import PackageSummaryCard from "./components/PackageSummaryCard.vue";
import SettingsMenu from "./components/SettingsMenu.vue";
import FiltersPanel from "./components/FiltersPanel.vue";
import IconArrowDown from "./components/icons/IconArrowDown.vue";
import IconArrowLeft from "./components/icons/IconArrowLeft.vue";
import IconArrowRight from "./components/icons/IconArrowRight.vue";
import IconClipboard from "./components/icons/IconClipboard.vue";
import IconDownload from "./components/icons/IconDownload.vue";
import IconExpand from "./components/icons/IconExpand.vue";
import IconUpload from "./components/icons/IconUpload.vue";
import IconReload from "./components/icons/IconReload.vue";
import IconBoxes from "./components/icons/IconBoxes.vue";
import IconColumns from "./components/icons/IconColumns.vue";
import IconFileJson from "./components/icons/IconFileJson.vue";
import IconFilter from "./components/icons/IconFilter.vue";
import IconLayers from "./components/icons/IconLayers.vue";
import IconMagnifier from "./components/icons/IconMagnifier.vue";
import IconWarning from "./components/icons/IconWarning.vue";
import IconWrench from "./components/icons/IconWrench.vue";
import ExportDialog from "./components/ExportDialog.vue";
import NetworkActivityBadge from "./components/NetworkActivityBadge.vue";
import NetworkLogDialog from "./components/NetworkLogDialog.vue";
import ReportDialog from "./components/ReportDialog.vue";
import IconScrollText from "./components/icons/IconScrollText.vue";
import VueJsonPretty from "vue-json-pretty";
import "vue-json-pretty/lib/styles.css";
import appPackageJson from "../../package.json";
import { JSON_INDENT } from "../core/constants";
import { dependencyListTitle, packageTitle } from "../core/utils/package/packageJson";
import { t } from "../core/i18n";
import { WORKSPACE_ROOT, workspacePatternsOf } from "../core/utils/package/workspaces";
import { isRowRetryable } from "./utils/packageJsonHistory";
import { loadTablesWithRows } from "./utils/tableRows";
import { isColumnVisible } from "../core/utils/tableColumns";
import {
    activeHealthFilterCount,
    columnsForHealthFilters,
    healthFiltersWithoutColumns,
} from "../core/utils/health/healthFilters";
import type { HealthFilters } from "../core/utils/health/healthFilters";
import { REPORT_COLUMN_KEYS, buildReport, reportFileBaseName } from "../core/report/buildReport";
import type { Report } from "../core/report/types";
import { replayRequest } from "./utils/networkLog";
import type { NetworkLogEntry } from "./utils/networkLog";
import type { DependencyListId, DependencyRow, PackageInfo } from "../core/types";

type ModalContent =
    | { kind: "table"; sectionId: string }
    | { kind: "sourceTree"; dependency: PackageInfo }
    | { kind: "summary"; dependency: DependencyRow }
    | { kind: "export"; sectionId: DependencyListId }
    | { kind: "networkLog" }
    | { kind: "report"; report: Report };

export default defineComponent({
    components: {
        DependenciesTable,
        ColumnVisibilityPanel,
        Modal,
        Accordion,
        CollapseTransition,
        SourceTreeBrowser,
        PackageSummaryCard,
        SettingsMenu,
        FiltersPanel,
        IconArrowDown,
        IconArrowLeft,
        IconArrowRight,
        IconClipboard,
        IconDownload,
        IconExpand,
        IconUpload,
        IconReload,
        IconBoxes,
        IconColumns,
        IconFileJson,
        IconFilter,
        IconLayers,
        IconMagnifier,
        IconWarning,
        IconWrench,
        IconScrollText,
        ExportDialog,
        NetworkActivityBadge,
        NetworkLogDialog,
        ReportDialog,
        VueJsonPretty,
    },
    setup() {
        const fileInputRef = ref<HTMLInputElement | null>(null);

        // One search box filters both tables.
        const searchInputId = useId();
        const searchQuery = ref("");
        const {
            visibleColumns,
            columnOrder,
            shrinkColumnLabels,
            visibleColumnKeys,
            toggleColumn,
            showColumns,
            reorderColumns,
        } = useColumnPreferences();

        // Session only: neither persisted nor in the share link.
        const healthFilters = ref<HealthFilters>({});
        const activeFilterCount = computed(() => activeHealthFilterCount(healthFilters.value));
        const isFiltersOpen = ref(false);
        const searchRowRef = ref<HTMLElement | null>(null);
        const filtersPanelRef = ref<InstanceType<typeof FiltersPanel> | null>(null);

        /** Scrolled past the panel, the sticky search row covers it: scroll its top to under the row. */
        function scrollFiltersPanelBelowSearchRow() {
            const panelTop = (filtersPanelRef.value!.$el as HTMLElement).getBoundingClientRect()
                .top;
            const rowBottom = searchRowRef.value!.getBoundingClientRect().bottom;
            if (panelTop >= rowBottom) {
                return;
            }
            window.scrollBy({ top: panelTop - rowBottom });
        }

        async function toggleFilters() {
            isFiltersOpen.value = !isFiltersOpen.value;
            if (!isFiltersOpen.value) {
                return;
            }
            await nextTick();
            scrollFiltersPanelBelowSearchRow();
        }
        const filtersPanelId = useId();

        // A filter on a hidden column shows that column, which fetches its missing data.
        watch(healthFilters, (filters) => showColumns(columnsForHealthFilters(filters)));

        // Hiding a column a filter reads drops that filter: later fetches skip the column's data.
        watch(visibleColumns, (visible) => {
            healthFilters.value = healthFiltersWithoutColumns(
                healthFilters.value,
                (key) => !isColumnVisible(visible, key),
            );
        });
        const {
            pkg,
            workspace,
            deps,
            devDeps,
            isLoadingDeps,
            isLoadingDevDeps,
            pendingColumns,
            loadError,
            history,
            historyIndex,
            canGoBack,
            canGoForward,
            goBack,
            goForward,
            loadPackageJsonText,
            isRetrying,
            retryFailedRows,
            fetchedColumns,
            fetchRowsWithColumns,
        } = usePackageJsonHistory(visibleColumns);
        const {
            isLoadingInput,
            urlInput,
            loadFromClipboard,
            loadFromFile,
            loadFromUrlInput,
            loadUrl,
            loadDependency,
            loadWorkspace,
        } = usePackageJsonSources(loadPackageJsonText, loadError);
        const { replaySteps } = useShareState(history, historyIndex, {
            loadUrl,
            loadDependency,
            loadWorkspace,
        });
        const workspaceSelectId = useId();

        // Workspaces are listed only for a GitHub repo URL; other sources get a hint.
        const hasUnlistedWorkspaces = computed(
            () => workspace.value === null && workspacePatternsOf(pkg.value).length > 0,
        );
        const workspaceNotes = computed(() =>
            [
                workspace.value?.truncated && t("workspaces.truncated"),
                workspace.value?.failed && t("workspaces.failed"),
                hasUnlistedWorkspaces.value && t("workspaces.hint"),
            ].filter((note) => typeof note === "string"),
        );

        function selectWorkspace(event: Event) {
            if (!workspace.value) {
                return;
            }
            loadWorkspace(workspace.value, (event.target as HTMLSelectElement).value);
        }

        // The built-in package.json stays the fallback view under a share link.
        loadPackageJsonText(JSON.stringify(appPackageJson, null, JSON_INDENT));
        replaySteps();

        function tableSection(
            id: DependencyListId,
            icon: Component,
            dependencies: DependencyRow[],
            isLoading: boolean,
        ) {
            const hasRetryableRows = dependencies.some(isRowRetryable);
            return {
                id,
                title: dependencyListTitle(id),
                icon,
                dependencies,
                isLoading,
                hasRetryableRows,
            };
        }

        const tableSections = computed(() => [
            tableSection("deps", IconBoxes, deps.value, isLoadingDeps.value),
            tableSection("devDeps", IconWrench, devDeps.value, isLoadingDevDeps.value),
        ]);

        const exportTitle = computed(() => packageTitle(pkg.value));

        // Export waits for tables and pending columns: the dialog reuses the rows they cache.
        const isLoadingTables = computed(
            () => pendingColumns.value.size > 0 || tableSections.value.some((s) => s.isLoading),
        );

        const modalContent = ref<ModalContent | null>(null);
        const expandedSection = computed(() => {
            const content = modalContent.value;
            return content?.kind === "table"
                ? tableSections.value.find((s) => s.id === content.sectionId)
                : null;
        });

        function tableModalTitle(section: string): string {
            const name = pkg.value?.name;
            return name ? t("modal.tableTitle", { section, name }) : section;
        }

        const modalTitle = computed(() => {
            const content = modalContent.value;
            switch (content?.kind) {
                case "table":
                    return tableModalTitle(expandedSection.value?.title ?? "");
                case "summary":
                    return content.dependency.name;
                case "sourceTree":
                    return t("sourceTree.title", { name: content.dependency.name });
                case "export":
                    return t("export.dialogTitle");
                case "networkLog":
                    return t("networkLog.title");
                case "report":
                    return t("report.dialogTitle");
                default:
                    return "";
            }
        });

        function expandTable(sectionId: string) {
            modalContent.value = { kind: "table", sectionId };
        }

        function openSourceTree(dependency: PackageInfo) {
            modalContent.value = { kind: "sourceTree", dependency };
        }

        function showPackageSummary(dependency: DependencyRow) {
            modalContent.value = { kind: "summary", dependency };
        }

        function openExport(sectionId: DependencyListId) {
            modalContent.value = { kind: "export", sectionId };
        }

        const isGeneratingReport = ref(false);
        const reportFileName = computed(() => reportFileBaseName(exportTitle.value));

        /** Fetches the columns the report reads, then shows the report of the rows the tables show. */
        async function generateReport() {
            isGeneratingReport.value = true;
            const tables = await loadTablesWithRows(
                tableSections.value,
                new Set(REPORT_COLUMN_KEYS),
                fetchRowsWithColumns,
            );
            isGeneratingReport.value = false;
            if (!tables) {
                return;
            }
            const report = buildReport(
                {
                    title: exportTitle.value,
                    tables,
                    searchQuery: searchQuery.value,
                    healthFilters: healthFilters.value,
                },
                new Date(),
            );
            modalContent.value = { kind: "report", report };
        }

        function openNetworkLog() {
            modalContent.value = { kind: "networkLog" };
        }

        /** Retries the table rows a failed request fed; without such rows, resends the request. */
        function retryNetworkRequest(entry: NetworkLogEntry) {
            const rows = [...deps.value, ...devDeps.value].filter(
                (row) => entry.subject?.dependencies.has(row.name) && isRowRetryable(row),
            );
            if (rows.length === 0) {
                replayRequest(entry);
                return;
            }
            void retryFailedRows(rows);
        }

        function closeModal() {
            modalContent.value = null;
        }

        const tableProps = computed(() => ({
            columns: visibleColumnKeys.value,
            searchQuery: searchQuery.value,
            healthFilters: healthFilters.value,
            shrinkLabels: shrinkColumnLabels.value,
            pendingColumns: pendingColumns.value,
            isRetrying: isRetrying.value,
        }));
        const tableListeners = {
            loadPackage: loadDependency,
            reorderColumns,
            openSourceTree,
            selectPackage: showPackageSummary,
            retryRow: (row: DependencyRow) => retryFailedRows([row]),
        };

        return {
            t,
            isLoadingInput,
            urlInput,
            fileInputRef,
            searchInputId,
            searchQuery,
            healthFilters,
            activeFilterCount,
            isFiltersOpen,
            searchRowRef,
            filtersPanelRef,
            toggleFilters,
            filtersPanelId,
            visibleColumns,
            columnOrder,
            shrinkColumnLabels,
            toggleColumn,
            pkg,
            workspace,
            workspaceSelectId,
            WORKSPACE_ROOT,
            workspaceNotes,
            selectWorkspace,
            loadError,
            history,
            historyIndex,
            canGoBack,
            canGoForward,
            goBack,
            goForward,
            loadFromClipboard,
            loadFromFile,
            loadFromUrlInput,
            tableSections,
            exportTitle,
            isLoadingTables,
            visibleColumnKeys,
            fetchedColumns,
            fetchRowsWithColumns,
            openExport,
            isGeneratingReport,
            reportFileName,
            generateReport,
            tableProps,
            tableListeners,
            modalContent,
            expandedSection,
            modalTitle,
            expandTable,
            openSourceTree,
            openNetworkLog,
            retryNetworkRequest,
            closeModal,
            isRetrying,
            retryFailedRows,
        };
    },
});
