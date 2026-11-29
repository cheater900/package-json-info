import type { DependencyListId, DependencyRow, DependencyTable } from "../../core/types";

/** Rows of one table holding every column in `columns`; null once the shown package.json changed. */
export type LoadRows = (
    list: DependencyListId,
    columns: ReadonlySet<string>,
) => Promise<DependencyRow[] | null>;

/** Dependency table as dialogs list it, before its rows load. */
export type TableRef = Pick<DependencyTable, "id" | "title">;

/**
 * `tables` with their rows for `columns`, loaded in parallel through
 * `loadRows`; null when any list comes back null: the shown package.json
 * changed mid-load, so no row set is valid.
 */
export async function loadTablesWithRows(
    tables: readonly TableRef[],
    columns: ReadonlySet<string>,
    loadRows: LoadRows,
): Promise<DependencyTable[] | null> {
    const rows = await Promise.all(tables.map((table) => loadRows(table.id, columns)));
    if (!rows.every((list) => list !== null)) {
        return null;
    }
    return tables.map((table, i) => ({ id: table.id, title: table.title, dependencies: rows[i] }));
}
