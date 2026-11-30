import { MARKDOWN_MIME_TYPE } from "../../constants";
import { markdownCell, markdownTableLines } from "../../utils/format/markdown";
import type { ExportDocument, ExportFormat } from "../types";

/** `# title`, then `## section` and a GFM table per section. */
function renderMarkdown(exportDocument: ExportDocument): Blob {
    const lines = [`# ${markdownCell(exportDocument.title)}`];
    for (const section of exportDocument.sections) {
        lines.push(
            "",
            `## ${markdownCell(section.title)}`,
            "",
            ...markdownTableLines(section.headers, section.rows),
        );
    }
    return new Blob([lines.join("\n") + "\n"], { type: MARKDOWN_MIME_TYPE });
}

export const markdownExporter: ExportFormat = {
    id: "markdown",
    extension: "md",
    render: renderMarkdown,
};
