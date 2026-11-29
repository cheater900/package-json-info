import { enableAutoUnmount } from "@vue/test-utils";
import { afterEach, beforeEach } from "vitest";
import { bindCore } from "../../src/app/coreBinding";
import { clearPackageInfoCache } from "../../src/core/api/trackedLookup";

bindCore();
// No test serves lookups an earlier test cached in memory.
beforeEach(clearPackageInfoCache);
// Wrappers mounted on document.body must not outlive their test.
enableAutoUnmount(afterEach);
// Each test starts with no stored settings, mounted DOM or address bar share steps.
// Network log stays per file: importing it here would load it before file mocks apply.
beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/");
});
