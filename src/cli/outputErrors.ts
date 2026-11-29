import { EXIT_LOAD_FAILURE } from "./constants";

/**
 * Lets `stream` drop writes once its reader is gone (`| head`): unhandled,
 * EPIPE crashes the process with a stack trace. Any other write error
 * (ENOSPC on `> /dev/full`) passes its message to `reportError` and exits
 * with EXIT_LOAD_FAILURE, since the output is incomplete.
 */
export function handleOutputErrors(
    stream: NodeJS.WritableStream,
    reportError: (message: string) => void,
    exit: (code: number) => void = process.exit,
): void {
    stream.on("error", (error: NodeJS.ErrnoException) => {
        if (error.code === "EPIPE") {
            return;
        }
        reportError(`${error.message}\n`);
        exit(EXIT_LOAD_FAILURE);
    });
}
