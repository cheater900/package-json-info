const MARKDOWN_LINE_BREAKS = /\r\n|\r|\n/g;

/**
 * Backslash-escaped so untrusted cell text renders literally: no raw HTML
 * (`<`), link or image (`[`), entity (`&`), emphasis or code span, math
 * (`$`, rendered by GitHub), and no `\\|` that unescapes a pipe and breaks
 * out of the cell.
 */
const MARKDOWN_SPECIAL_CHARS = /[\\`*_~[\]<>|&$]/g;

/** Keeps a cell on one table line, inside its column, as plain text. */
export function markdownCell(value: string): string {
    return value.replace(MARKDOWN_LINE_BREAKS, " ").replace(MARKDOWN_SPECIAL_CHARS, "\\$&");
}

function markdownRow(values: string[]): string {
    return `| ${values.map(markdownCell).join(" | ")} |`;
}

/** GFM table lines: header row, delimiter row, then one line per row. */
export function markdownTableLines(headers: string[], rows: string[][]): string[] {
    return [markdownRow(headers), markdownRow(headers.map(() => "---")), ...rows.map(markdownRow)];
}
