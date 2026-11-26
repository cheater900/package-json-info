import { FAILED_VALUE, MISSING_VALUE } from "../constants";
import { t } from "../i18n";
import { isPackageError } from "../types";
import type { DependencyRow, PackageInfo } from "../types";
import { formatCell } from "../utils/dependencyRowFormatting";
import { slugFileBaseName } from "../utils/fileName";
import { NAME_COLUMN_KEY, isDataColumn, toggleableColumnsFor } from "../utils/tableColumns";
import type { ColumnDef } from "../utils/tableColumns";
import type { ExportDocument, ExportSection } from "./types";

export type ExportTableInput = {
    title: string;
    dependencies: DependencyRow[];
};

/** Suffix of an export file name: `<package slug>-dependencies.<ext>`. */
const FILE_NAME_SUFFIX = "dependencies";

function cellText(column: ColumnDef, row: PackageInfo): string {
    if (row.failedLookups?.[column.key]) {
        return FAILED_VALUE;
    }
    if (column.render === "link") {
        return row.sourceCode ?? MISSING_VALUE;
    }
    return String(formatCell(column.key, row));
}

function rowCells(columns: ColumnDef[], row: DependencyRow): string[] {
    if (!isPackageError(row)) {
        return [row.name, ...columns.map((column) => cellText(column, row))];
    }
    const cells = columns.map(() => "");
    if (cells.length > 0) {
        cells[0] = t("table.rowError", { error: row.error });
    }
    return [row.name, ...cells];
}

/**
 * Builds the export of every row of `tables`: Name, then the `columnKeys`
 * columns in that order. Button columns carry no data and are dropped; link
 * columns export their URL.
 */
export function buildExportDocument(
    title: string,
    tables: ExportTableInput[],
    columnKeys: readonly string[],
): ExportDocument {
    const columns = toggleableColumnsFor(columnKeys).filter(isDataColumn);
    const headers = [t(`columns.${NAME_COLUMN_KEY}`), ...columns.map((c) => c.label)];
    const sections: ExportSection[] = tables.map((table) => ({
        title: table.title,
        headers,
        rows: table.dependencies.map((row) => rowCells(columns, row)),
    }));
    return { title, sectionHeader: t("export.sectionHeader"), sections };
}

/** File name without extension, e.g. "@vue/test-utils" -> "vue-test-utils-dependencies". */
export function exportFileBaseName(title: string): string {
    return slugFileBaseName(title, FILE_NAME_SUFFIX);
}
