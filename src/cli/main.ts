#!/usr/bin/env node
import { handleOutputErrors } from "./outputErrors";
import { run } from "./run";

handleOutputErrors(process.stdout, (message) => process.stderr.write(message));

// A failing stderr has nowhere left to report to.
handleOutputErrors(process.stderr, () => {});
process.exitCode = await run(process.argv.slice(2), {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
});
