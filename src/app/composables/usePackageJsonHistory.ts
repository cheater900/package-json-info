import { ref, computed, watch, toRaw } from "vue";
import type { Ref } from "vue";
import { fetchPackagesInfo } from "../../core/api/npmPackage";
import { clearPackageInfoCache } from "../../core/api/trackedLookup";
import {
    createHistoryEntry,
    pushHistoryEntry,
    canGoBack as canGoBackPure,
    canGoForward as canGoForwardPure,
    columnsMissingFrom,
    entryCoversColumns,
    isEntryCacheValid,
    isRowRetryable,
    replaceRows,
} from "../utils/packageJsonHistory";
import { dependencyInputsOf, parsePackageJsonText } from "../../core/utils/package/packageJson";
import type { PackageJson } from "../../core/utils/package/packageJson";
import type { EntrySource, HistoryEntry } from "../utils/packageJsonHistory";
import type { WorkspaceContext } from "../../core/utils/package/workspaces";
import type { DependencyListId, DependencyRow } from "../../core/types";
import { githubToken, settings } from "../settings";

/**
 * Owns the package.json history stack (back/forward navigation) and keeps
 * `deps`/`devDeps` in sync with the current entry, fetching (or re-fetching,
 * if `visibleColumns` has changed) as needed. Each loaded package.json
 * becomes a history entry, caching its own fetched deps/devDeps; navigating
 * back/forward restores an entry's cached data directly (no request) when
 * it's still valid for the current visibleColumns - otherwise (never
 * fetched, or fetched without some visible column) it fetches, though even
 * then core's own name/slug-level lookup caching means only genuinely new
 * data triggers a request. A column change keeps the shown rows: hiding a
 * column needs no fetch, showing one marks it in `pendingColumns` until
 * its data arrives.
 */
export function usePackageJsonHistory(visibleColumns: Ref<ReadonlySet<string>>) {
    const pkg = ref<PackageJson | null>(null);
    const workspace = ref<WorkspaceContext | null>(null);
    const deps = ref<DependencyRow[]>([]);
    const devDeps = ref<DependencyRow[]>([]);
    const isLoadingDeps = ref(false);
    const isLoadingDevDeps = ref(false);

    // Columns shown with the previous rows while their data loads.
    const pendingColumns = ref<ReadonlySet<string>>(new Set());
    const loadError = ref<string | null>(null);
    const history = ref<HistoryEntry[]>([]);
    const historyIndex = ref(-1);
    const canGoBack = computed(() => canGoBackPure(historyIndex.value));
    const canGoForward = computed(() => canGoForwardPure(history.value, historyIndex.value));

    // Latest fetch started per entry. A slower, older fetch for the same entry
    // (e.g. columns toggled mid-fetch) finishes later and must not win.
    const latestFetchByEntry = new WeakMap<HistoryEntry, symbol>();
    const isRetrying = ref(false);

    // A full fetch in flight (revisit retrying failed rows) must outlive a column toggle.
    const isFullFetchRunning = computed(() => isLoadingDeps.value || isLoadingDevDeps.value);

    function currentEntry(): HistoryEntry | undefined {
        return history.value[historyIndex.value];
    }

    function isCurrentEntry(entry: HistoryEntry) {
        return currentEntry() === entry;
    }

    // Columns the current entry's rows hold data for; empty until its first fetch ends.
    const fetchedColumns = computed<ReadonlySet<string>>(
        () => currentEntry()?.visibleColumnsSnapshot ?? new Set(),
    );

    /**
     * Validates raw package.json text and, on success, records it as a new
     * history entry and applies it. Returns true on success; on failure,
     * sets loadError and leaves the previous content untouched. `sourceWorkspace`
     * names the monorepo the text came from, if any; `source` says where a
     * share link can load the text again.
     */
    function loadPackageJsonText(
        text: string,
        sourceWorkspace: WorkspaceContext | null = null,
        source: EntrySource | null = null,
    ) {
        const result = parsePackageJsonText(text);
        if (!result.ok) {
            loadError.value = result.error.message;
            return false;
        }
        loadError.value = null;
        const pushed = pushHistoryEntry(
            history.value,
            historyIndex.value,
            createHistoryEntry(text, result.value, sourceWorkspace, source),
        );
        history.value = pushed.history;
        historyIndex.value = pushed.index;
        applyCurrentHistoryEntry();
        return true;
    }

    function moveInHistory(step: number) {
        historyIndex.value += step;
        loadError.value = null;
        applyCurrentHistoryEntry();
    }

    function goBack() {
        if (!canGoBack.value) {
            return;
        }
        moveInHistory(-1);
    }

    function goForward() {
        if (!canGoForward.value) {
            return;
        }
        moveInHistory(1);
    }

    /** Shows `depsRows` + `devDepsRows` as fully loaded: nothing loading, no pending column. */
    function showLoadedRows(depsRows: DependencyRow[], devDepsRows: DependencyRow[]) {
        deps.value = depsRows;
        devDeps.value = devDepsRows;
        isLoadingDeps.value = false;
        isLoadingDevDeps.value = false;
        pendingColumns.value = new Set();
    }

    /**
     * Shows the current entry. `isColumnChange` keeps cached rows that still
     * cover every visible column as they are, without retrying failed rows,
     * and keeps the shown rows during a fetch for newly visible columns.
     */
    function applyCurrentHistoryEntry(isColumnChange = false) {
        const entry = currentEntry();
        if (!entry) {
            return;
        }
        pkg.value = entry.pkg;
        workspace.value = entry.workspace;
        const isCached =
            isEntryCacheValid(entry, visibleColumns.value) ||
            (isColumnChange &&
                !isFullFetchRunning.value &&
                entryCoversColumns(entry, visibleColumns.value));
        if (isCached) {
            // Columns toggled back mid-fetch: that fetch must not overwrite the cached rows.
            // A finished fetch keeps its token, so a retry in flight still applies.
            if (isFullFetchRunning.value || pendingColumns.value.size > 0) {
                latestFetchByEntry.delete(toRaw(entry));
            }
            showLoadedRows(entry.deps, entry.devDeps);
            return;
        }
        fetchEntryDependencies(entry, isColumnChange);
    }

    /**
     * Fetches (or re-fetches, if visibleColumns has changed) an entry's
     * deps/devDeps and caches them on the entry. The fetch stops starting
     * rows once the entry is no longer current (position alone isn't enough,
     * since loading after going back reuses the same index) or a newer fetch
     * replaces it, so share link replay cannot pile up table fetches. A
     * stopped fetch caches nothing; a revisit refetches from memoized lookups.
     * `keepRows` leaves already fetched rows shown and marks only the columns
     * they lack as pending.
     */
    async function fetchEntryDependencies(entry: HistoryEntry, keepRows: boolean) {
        const fetchToken = Symbol();
        latestFetchByEntry.set(toRaw(entry), fetchToken);
        let isStopped = false;
        const isCancelled = () => {
            isStopped ||=
                !isCurrentEntry(entry) || latestFetchByEntry.get(toRaw(entry)) !== fetchToken;
            return isStopped;
        };
        const rawDeps = dependencyInputsOf(entry.pkg, "deps");
        const rawDevDeps = dependencyInputsOf(entry.pkg, "devDeps");
        const visibleColumnsAtFetchTime = new Set(visibleColumns.value);
        if (keepRows && entry.deps !== null && entry.devDeps !== null) {
            pendingColumns.value = columnsMissingFrom(
                entry.visibleColumnsSnapshot,
                visibleColumnsAtFetchTime,
            );
        } else {
            // An empty list isn't shown as loading, so drop the previous entry's
            // rows now instead of showing them until the other list finishes.
            deps.value = [];
            devDeps.value = [];
            isLoadingDeps.value = rawDeps.length > 0;
            isLoadingDevDeps.value = rawDevDeps.length > 0;
            pendingColumns.value = new Set();
        }
        const fetchOptions = {
            visibleColumns: visibleColumnsAtFetchTime,
            rootPackage: entry.pkg.name ?? null,
            isCancelled,
        };
        const [depsResult, devDepsResult] = await Promise.all([
            fetchPackagesInfo(rawDeps, fetchOptions),
            fetchPackagesInfo(rawDevDeps, fetchOptions),
        ]);
        if (!depsResult || !devDepsResult || isCancelled()) {
            return;
        }
        entry.deps = depsResult;
        entry.devDeps = devDepsResult;
        entry.visibleColumnsSnapshot = visibleColumnsAtFetchTime;
        showLoadedRows(depsResult, devDepsResult);
    }

    /**
     * Refetches the retryable rows among `rows` (one table's rows) under the
     * columns the entry was fetched with, and swaps them into the entry's
     * cache and both tables (a package can be in deps and devDeps). Failed
     * lookups were evicted from the memo caches, so the refetch goes live.
     * Applies only while the same entry is current and no full fetch started
     * since; else the fresher rows win and no further row starts. Skipped
     * while a table or column fetch runs: it refetches the rows anyway.
     */
    async function retryFailedRows(rows: readonly DependencyRow[]): Promise<void> {
        const entry = currentEntry();
        const isFetching = isFullFetchRunning.value || pendingColumns.value.size > 0;
        if (!entry?.deps || !entry.devDeps || isFetching || isRetrying.value) {
            return;
        }
        const inputs = rows.filter(isRowRetryable).map(({ name, version }) => ({ name, version }));
        if (inputs.length === 0) {
            return;
        }
        const fetchToken = latestFetchByEntry.get(toRaw(entry));
        const isStillWanted = () =>
            isCurrentEntry(entry) && latestFetchByEntry.get(toRaw(entry)) === fetchToken;
        isRetrying.value = true;

        // The entry's snapshot may hold hidden columns too; retried rows must keep them.
        const retried = await fetchPackagesInfo(inputs, {
            visibleColumns: new Set(entry.visibleColumnsSnapshot ?? visibleColumns.value),
            rootPackage: entry.pkg.name ?? null,
            isCancelled: () => !isStillWanted(),
        });
        isRetrying.value = false;
        if (!retried || !isStillWanted()) {
            return;
        }
        entry.deps = replaceRows(entry.deps, retried);
        entry.devDeps = replaceRows(entry.devDeps, retried);
        deps.value = entry.deps;
        devDeps.value = entry.devDeps;
    }

    /**
     * Current entry's rows of `list` holding every column in `columns`; null
     * once the entry changed. Cached rows that cover `columns` come back
     * without a fetch; else only lookups missing from the memo caches hit the
     * network. Leaves `deps`, `devDeps` and the entry cache untouched, so the
     * tables neither reload nor change.
     */
    async function fetchRowsWithColumns(
        list: DependencyListId,
        columns: ReadonlySet<string>,
    ): Promise<DependencyRow[] | null> {
        const entry = currentEntry();
        if (!entry) {
            return null;
        }
        if (entryCoversColumns(entry, columns)) {
            return entry[list];
        }
        const rows = await fetchPackagesInfo(dependencyInputsOf(entry.pkg, list), {
            visibleColumns: new Set(columns),
            rootPackage: entry.pkg.name ?? null,
            isCancelled: () => !isCurrentEntry(entry),
        });
        return isCurrentEntry(entry) ? rows : null;
    }

    /**
     * Clears the lookup caches and drops every entry's column snapshot so
     * each one refetches when shown, then refetches the current one. Cells
     * that failed earlier (rate limit, proxy) are cached as missing until
     * then. Lookups and fetches still in flight started under the old
     * settings, so the refetch shares none of them and their results are
     * discarded.
     */
    function refetchAllEntries() {
        clearPackageInfoCache();
        for (const entry of history.value) {
            entry.visibleColumnsSnapshot = null;
            latestFetchByEntry.delete(toRaw(entry));
        }
        applyCurrentHistoryEntry();
    }

    // A new token lifts the GitHub rate limit; purging it needs no refetch.
    watch(githubToken, (token) => {
        if (!token) {
            return;
        }
        refetchAllEntries();
    });

    watch(() => settings.proxyUrl, refetchAllEntries);

    // When column visibility changes, re-check whether the current entry's
    // cached data still covers every visible column - and re-fetch if not.
    watch(
        visibleColumns,
        () => {
            applyCurrentHistoryEntry(true);
        },
        { deep: true },
    );

    return {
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
    };
}
