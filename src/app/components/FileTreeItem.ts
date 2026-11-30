import { ref, defineComponent } from "vue";
import type { PropType } from "vue";
import type { FileTreeNode } from "../../core/utils/fileTree";
import IconChevronRight from "./icons/IconChevronRight.vue";
import IconFile from "./icons/IconFile.vue";
import IconFolder from "./icons/IconFolder.vue";
import IconFolderOpen from "./icons/IconFolderOpen.vue";

export default defineComponent({
    // Required for the template's self-reference (<file-tree-item> nested
    // inside its own template, for subdirectories) to resolve - Vue's
    // component resolver falls back to a component's own `name` when a tag
    // isn't otherwise registered.
    name: "FileTreeItem",
    components: { IconChevronRight, IconFile, IconFolder, IconFolderOpen },
    props: {
        node: {
            type: Object as PropType<FileTreeNode>,
            required: true,
        },
        selectedPath: {
            type: String,
            default: null,
        },
    },
    emits: ["select-file"],
    setup() {
        const expanded = ref(false);
        return { expanded };
    },
});
