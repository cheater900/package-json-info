import { computed, defineComponent } from "vue";
import type { PropType } from "vue";
import { t } from "../../core/i18n";
import { fmtList, formatCell } from "../../core/utils/format/dependencyRowFormatting";
import { healthBand } from "../../core/utils/health/healthScore";
import { hasLicenseWarning } from "../../core/utils/package/license";
import { FAILED_VALUE, MISSING_VALUE, REFERRER_POLICY } from "../../core/constants";
import type { PackageInfo } from "../../core/types";
import type { ColumnDef } from "../../core/utils/tableColumns";
import IconExternalLink from "./icons/IconExternalLink.vue";
import IconFolderTree from "./icons/IconFolderTree.vue";
import IconWarning from "./icons/IconWarning.vue";
import Tooltip from "./Tooltip.vue";

/**
 * One dependency value rendered per its column's `render` kind: link,
 * button, health score, or formatted text. A failed lookup shows
 * FAILED_VALUE with the error as tooltip instead. A pending cell shows a
 * loading icon while its column's data loads.
 */
export default defineComponent({
    components: { IconExternalLink, IconFolderTree, IconWarning, Tooltip },
    props: {
        column: {
            type: Object as PropType<ColumnDef>,
            required: true,
        },

        /** Error rows pass too: every field but name and version reads as missing. */
        dependency: {
            type: Object as PropType<Partial<PackageInfo>>,
            required: true,
        },
        isPending: {
            type: Boolean,
            default: false,
        },
    },
    emits: ["open-source-tree"],
    setup(props) {
        const failedLookupError = computed(
            () => props.dependency.failedLookups?.[props.column.key],
        );
        const healthTooltip = computed(() => {
            const signalKeys = props.dependency.healthSignals ?? [];
            const signals = fmtList(signalKeys.map((key) => t(`health.signals.${key}`)));
            return t("health.tooltip", { signals });
        });
        return {
            t,
            formatCell,
            hasLicenseWarning,
            healthBand,
            healthTooltip,
            failedLookupError,
            FAILED_VALUE,
            MISSING_VALUE,
            REFERRER_POLICY,
        };
    },
});
