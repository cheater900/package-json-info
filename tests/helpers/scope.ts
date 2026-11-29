import { effectScope } from "vue";
import { onTestFinished } from "vitest";

/** Runs `fn` in a fresh effect scope stopped when the test ends; returns its result. */
export function runInTestScope<T>(fn: () => T): T {
    const scope = effectScope();
    onTestFinished(() => scope.stop());
    return scope.run(fn)!;
}
