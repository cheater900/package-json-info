import { join } from "node:path";
import { afterEach, beforeEach, vi } from "vitest";
import { createTempDir } from "./cli";

// Fresh HOME + XDG_CACHE_HOME per test: CLI runs never write the real
// ~/.cache, and no test serves lookups an earlier test stored on disk.
beforeEach(async () => {
    const home = await createTempDir();
    vi.stubEnv("HOME", home);
    vi.stubEnv("XDG_CACHE_HOME", join(home, ".cache"));
});

afterEach(() => {
    vi.unstubAllEnvs();
});
