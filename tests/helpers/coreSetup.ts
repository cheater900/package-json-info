import { beforeEach } from "vitest";
import { clearPackageInfoCache } from "../../src/core/api/trackedLookup";
import { resetCoreRuntime } from "./core";

// No test serves lookups an earlier test cached in memory.
beforeEach(() => {
    resetCoreRuntime();
    clearPackageInfoCache();
});
