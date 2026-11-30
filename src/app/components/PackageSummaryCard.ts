import { defineComponent } from "vue";
import type { PropType } from "vue";
import { t } from "../../core/i18n";
import { COLUMN_ICONS } from "./icons/columnIcons";
import { fmtStaleNote } from "../../core/utils/format/dependencyRowFormatting";
import { TOGGLEABLE_COLUMNS } from "../../core/utils/tableColumns";
import { isPackageError } from "../../core/types";
import type { DependencyRow } from "../../core/types";
import DependencyCell from "./DependencyCell.vue";

export default defineComponent({
    components: { DependencyCell },
    props: {
        dependency: {
            type: Object as PropType<DependencyRow>,
            required: true,
        },
    },
    emits: ["open-source-tree"],
    setup() {
        // Every column but Name (already shown as the card's title) - the
        // same set DependenciesTable renders, so the card always mirrors
        // whatever columns exist without a second list to keep in sync.
        return {
            COLUMN_ICONS,
            t,
            fmtStaleNote,
            isPackageError,
            summaryColumns: TOGGLEABLE_COLUMNS,
        };
    },
});
