import { beforeEach } from "vitest";
import { bindCore } from "../../src/app/coreBinding";
import { clearPackageInfoCache } from "../../src/core/api/trackedLookup";

bindCore();
// No test serves lookups an earlier test cached in memory.
beforeEach(clearPackageInfoCache);
