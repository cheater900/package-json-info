import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { handleOutputErrors } from "../../../src/cli/outputErrors";
import { EXIT_LOAD_FAILURE } from "../../../src/cli/constants";

function errorWithCode(code: string) {
    return Object.assign(new Error(`${code} message`), { code });
}

function watchedStream() {
    const stream = new PassThrough();
    const reportError = vi.fn();
    const exit = vi.fn();
    handleOutputErrors(stream, reportError, exit);
    return { stream, reportError, exit };
}

describe("handleOutputErrors", () => {
    it("ignores EPIPE", () => {
        const { stream, reportError, exit } = watchedStream();

        stream.emit("error", errorWithCode("EPIPE"));

        expect(reportError).not.toHaveBeenCalled();
        expect(exit).not.toHaveBeenCalled();
    });

    it("reports other error + exits with load failure", () => {
        const { stream, reportError, exit } = watchedStream();

        stream.emit("error", errorWithCode("ENOSPC"));

        expect(reportError).toHaveBeenCalledWith("ENOSPC message\n");
        expect(exit).toHaveBeenCalledWith(EXIT_LOAD_FAILURE);
    });
});
