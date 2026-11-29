import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { useExportLock } from "../../../../src/app/composables/useExportLock";
import { stubDownload } from "../../../helpers/download";

const FILE_NAME = "file.txt";

function textBlob() {
    return new Blob(["text"]);
}

let download: ReturnType<typeof stubDownload>;

beforeEach(() => {
    download = stubDownload();
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("useExportLock", () => {
    it("downloads rendered file", async () => {
        const { exportFile } = useExportLock();
        expect(await exportFile(textBlob, FILE_NAME)).toBe(true);
        expect(download.click).toHaveBeenCalledOnce();
    });

    it("refuses second export while first holds lock", async () => {
        const { isExporting, exportFile } = useExportLock();
        const first = exportFile(textBlob, FILE_NAME);
        expect(isExporting.value).toBe(true);
        expect(await exportFile(textBlob, FILE_NAME)).toBe(false);
        expect(await first).toBe(true);
    });

    it("unlocks in later task, not at once", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout"] });
        const { isExporting, exportFile } = useExportLock();
        await exportFile(textBlob, FILE_NAME);
        expect(isExporting.value).toBe(true);
        vi.runAllTimers();
        expect(isExporting.value).toBe(false);
    });

    it("flags failed render, clears flag on next success", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout"] });
        const { hasFailed, exportFile } = useExportLock();
        const failingRender = () => {
            throw new Error("render failed");
        };
        expect(await exportFile(failingRender, FILE_NAME)).toBe(false);
        expect(hasFailed.value).toBe(true);
        vi.runAllTimers();
        await exportFile(textBlob, FILE_NAME);
        expect(hasFailed.value).toBe(false);
    });
});
