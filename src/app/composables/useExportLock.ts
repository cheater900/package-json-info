import { ref } from "vue";
import { downloadBlob } from "../utils/dom/download";

/**
 * Saves rendered files one at a time: a double click must not save the
 * file twice. `hasFailed` tells whether the last save failed.
 */
export function useExportLock() {
    const isExporting = ref(false);
    const hasFailed = ref(false);

    /**
     * A sync render (PDF of a big table) blocks the page; clicks made
     * meanwhile queue up and run after it. Unlock after them, in a later task.
     */
    function unlockAfterQueuedClicks() {
        setTimeout(() => {
            isExporting.value = false;
        });
    }

    /**
     * Renders and downloads one file as `fileName`; false when another
     * export holds the lock or the render fails. Format libraries can fail
     * on input or browser limits beyond this app's control.
     */
    async function exportFile(
        render: () => Blob | Promise<Blob>,
        fileName: string,
    ): Promise<boolean> {
        if (isExporting.value) {
            return false;
        }
        isExporting.value = true;
        hasFailed.value = false;
        try {
            downloadBlob(await render(), fileName);
        } catch {
            hasFailed.value = true;
        }
        unlockAfterQueuedClicks();
        return !hasFailed.value;
    }

    return { isExporting, hasFailed, exportFile };
}
