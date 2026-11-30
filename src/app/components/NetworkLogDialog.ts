import { computed, defineComponent } from "vue";
import { MISSING_VALUE, DISPLAY_LOCALE } from "../../core/constants";
import { t } from "../../core/i18n";
import { NETWORK_LOG_URL_MAX_LENGTH } from "../constants";
import { formatByteSize } from "../../core/utils/bytes";
import { fmtList } from "../../core/utils/format/dependencyRowFormatting";
import { columnLabel } from "../../core/utils/tableColumns";
import { networkLogEntries, networkLogSummary } from "../utils/networkLog";
import type { NetworkLogEntry } from "../utils/networkLog";
import { STATE_ICONS } from "./icons/networkStateIcons";
import IconReload from "./icons/IconReload.vue";
import TextWrapped from "./TextWrapped.vue";

const HEADERS = [
    "state",
    "time",
    "request",
    "package",
    "dependencies",
    "columns",
    "status",
    "size",
    "actions",
];

function formatTime(startedAt: number): string {
    return new Date(startedAt).toLocaleTimeString(DISPLAY_LOCALE);
}

function formatDependencies(entry: NetworkLogEntry): string {
    return fmtList([...(entry.subject?.dependencies ?? [])]);
}

function formatColumns(entry: NetworkLogEntry): string {
    return fmtList([...(entry.subject?.columns ?? [])].map(columnLabel));
}

function formatSize(entry: NetworkLogEntry): string {
    return entry.sizeBytes === null ? MISSING_VALUE : formatByteSize(entry.sizeBytes);
}

/**
 * Modal content listing every logged request, newest first, with a
 * summary line. Failed rows get a retry button emitting `retry`.
 */
export default defineComponent({
    components: { IconReload, TextWrapped },
    emits: ["retry"],
    setup() {
        const entries = computed(() => [...networkLogEntries].reverse());
        const summary = computed(() => t("networkLog.summary", networkLogSummary.value));
        return {
            t,
            MISSING_VALUE,
            headers: HEADERS,
            STATE_ICONS,
            NETWORK_LOG_URL_MAX_LENGTH,
            entries,
            summary,
            formatTime,
            formatDependencies,
            formatColumns,
            formatSize,
        };
    },
});
