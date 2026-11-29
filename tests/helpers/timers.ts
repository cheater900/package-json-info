/** Resolves in a later task, once timers queued for now have run. */
export function nextTask(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve));
}
