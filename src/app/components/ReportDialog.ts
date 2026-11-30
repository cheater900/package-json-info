import { defineComponent } from "vue";
import type { PropType } from "vue";
import { MARKDOWN_MIME_TYPE } from "../../core/constants";
import { t } from "../../core/i18n";
import { renderReportMarkdown } from "../../core/report/renderMarkdown";
import { renderReportPdf } from "../../core/report/renderPdf";
import type { Report } from "../../core/report/types";
import { useExportLock } from "../composables/useExportLock";
import IconDownload from "./icons/IconDownload.vue";

/** Report level 1 renders as h2: the page title holds the only h1. */
const HEADING_LEVEL_OFFSET = 1;
const REPORT_EXTENSION_MARKDOWN = "md";
const REPORT_EXTENSION_PDF = "pdf";

function headingTag(level: number): string {
    return `h${level + HEADING_LEVEL_OFFSET}`;
}

/**
 * Shows a built report: headings, paragraphs, lists and tables as HTML,
 * text only. Footer buttons save it as Markdown or PDF.
 */
export default defineComponent({
    components: { IconDownload },
    props: {
        report: {
            type: Object as PropType<Report>,
            required: true,
        },

        /** File name without extension. */
        fileBaseName: {
            type: String,
            required: true,
        },
    },
    setup(props) {
        const { isExporting, hasFailed, exportFile } = useExportLock();

        function exportMarkdown() {
            return exportFile(
                () => new Blob([renderReportMarkdown(props.report)], { type: MARKDOWN_MIME_TYPE }),
                `${props.fileBaseName}.${REPORT_EXTENSION_MARKDOWN}`,
            );
        }

        function exportPdf() {
            return exportFile(
                () => renderReportPdf(props.report),
                `${props.fileBaseName}.${REPORT_EXTENSION_PDF}`,
            );
        }

        return { t, hasFailed, isExporting, headingTag, exportMarkdown, exportPdf };
    },
});
