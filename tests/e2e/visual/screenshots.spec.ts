import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
    mockExternalApis,
    loadJson,
    openApp,
    shownPackageName,
    VIEWPORT_PHONE_SMALL,
} from "../helpers";
import { STORAGE_KEY_SETTINGS } from "../../../src/app/constants";
import { NPM_REGISTRY_URL } from "../../../src/core/constants";
import { minimalRegistryDoc } from "../../fixtures/dependencies";
import { buildNpmTarball } from "../../fixtures/tarball";

/**
 * Not part of the regular e2e suite: the chromium project ignores visual/.
 * Run with `npm run screenshots`, then open the PNGs in ./screenshots/.
 * README.md shows some of them; rerun after UI changes.
 */

const VIEWPORT_HEIGHT = 900;
const VIEWPORT_LARGE_DESKTOP = { width: 1400, height: VIEWPORT_HEIGHT };
const VIEWPORT_MID_DESKTOP = { width: 900, height: VIEWPORT_HEIGHT };
const VIEWPORT_NARROW = { width: 600, height: VIEWPORT_HEIGHT };
const VIEWPORT_PHONE = { width: 390, height: 844 };
const TREE_PACKAGE_TARBALL_URL = `${NPM_REGISTRY_URL}/tree-pkg/-/tree-pkg-1.0.0.tgz`;
const DEMO_PACKAGE_JSON = {
    name: "demo",
    dependencies: { "left-pad": "^1.0.0", react: "^18.0.0" },
    devDependencies: { vite: "^5.0.0" },
};

test.beforeEach(async ({ page }) => {
    await mockExternalApis(page);
});

test("default view - fresh load", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("cell", { name: "vue", exact: true }).waitFor();
    await page.screenshot({ path: "screenshots/01-default.png", fullPage: true });
});

test("deps expanded - small package.json, both tables open", async ({ page }) => {
    await openApp(page);
    await loadJson(page, DEMO_PACKAGE_JSON);
    await page.getByRole("cell", { name: "left-pad", exact: true }).waitFor();
    await page.screenshot({ path: "screenshots/02-deps-expanded.png", fullPage: true });
});

test("error state - invalid JSON pasted from clipboard", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");
    await page.evaluate(() => navigator.clipboard.writeText("{ not valid json"));
    await page.getByRole("button", { name: "Paste from clipboard" }).click();
    await page.getByRole("alert").waitFor();
    await page.screenshot({ path: "screenshots/03-error-state.png", fullPage: true });
});

test("narrow viewport - default view at mobile width", async ({ page }) => {
    await page.setViewportSize(VIEWPORT_PHONE);
    await page.goto("/");
    await page.screenshot({ path: "screenshots/04-narrow-viewport.png", fullPage: true });
});

test("package.json viewer - vue-json-pretty tree view, open by default", async ({ page }) => {
    await page.goto("/");
    await page.getByText('"dependencies"').waitFor();
    await page.screenshot({ path: "screenshots/05-json-viewer.png", fullPage: true });
});

/** Waits for modal slide-in and backdrop fade to end, so shot shows modal at rest. */
async function waitForModalTransition(page: Page) {
    await expect(page.locator(".modal-enter-active")).toHaveCount(0);
}

async function openColumnsPanel(page: Page) {
    await openApp(page);
    await page.locator(".column-visibility-panel").waitFor();
}

test("columns panel - normal width, single grid", async ({ page }) => {
    await page.setViewportSize(VIEWPORT_NARROW);
    await openColumnsPanel(page);
    await page.screenshot({ path: "screenshots/06-columns-panel-normal.png", fullPage: true });
});

test("columns panel - mid-size desktop, two grids", async ({ page }) => {
    await page.setViewportSize(VIEWPORT_MID_DESKTOP);
    await openColumnsPanel(page);
    await page.screenshot({ path: "screenshots/07-columns-panel-mid-desktop.png", fullPage: true });
});

test("columns panel - large desktop, three grids", async ({ page }) => {
    await page.setViewportSize(VIEWPORT_LARGE_DESKTOP);
    await openColumnsPanel(page);
    await page.screenshot({
        path: "screenshots/08-columns-panel-large-desktop.png",
        fullPage: true,
    });
});

test("settings menu - gear dropdown open", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Open settings" }).click();
    await page.getByRole("dialog", { name: "Settings" }).waitFor();
    await page.screenshot({ path: "screenshots/09-settings-menu.png" });
});

test("light theme - default view", async ({ page }) => {
    await page.addInitScript((key) => {
        localStorage.setItem(key, JSON.stringify({ theme: "light" }));
    }, STORAGE_KEY_SETTINGS);
    await page.goto("/");
    await page.screenshot({ path: "screenshots/10-light-theme.png", fullPage: true });
});

test("phone viewport - 360 px, table scrolled sideways, Name column sticky", async ({ page }) => {
    await page.setViewportSize(VIEWPORT_PHONE_SMALL);
    await openApp(page);
    await page.getByRole("cell", { name: "vue", exact: true }).waitFor();
    await page
        .locator("table.deps-table")
        .first()
        .evaluate((el) => {
            el.scrollLeft = el.scrollWidth;
        });
    await page.screenshot({ path: "screenshots/11-phone-table.png", fullPage: true });
});

test("package summary - View button opens dependency info modal", async ({ page }) => {
    await openApp(page);
    await loadJson(page, DEMO_PACKAGE_JSON);
    await page.getByRole("button", { name: "View react" }).first().click();
    await page.getByRole("dialog", { name: "react" }).waitFor();
    await waitForModalTransition(page);
    await page.screenshot({ path: "screenshots/12-package-summary.png" });
});

test("source tree - View tree browses npm tarball, shows file", async ({ page }) => {
    await page.route(`${NPM_REGISTRY_URL}/tree-pkg`, async (route) => {
        await route.fulfill({
            json: {
                ...minimalRegistryDoc,
                versions: { "1.0.0": { dist: { tarball: TREE_PACKAGE_TARBALL_URL } } },
            },
        });
    });
    const tarball = buildNpmTarball({
        "README.md": "# tree-pkg\n",
        "index.js": 'module.exports = require("./src/pad");\n',
        "src/pad.js": [
            'export function pad(text, width, fill = " ") {',
            "    return String(text).padStart(width, fill);",
            "}",
            "",
        ].join("\n"),
        "src/trim.js": "export const trim = (text) => text.trim();\n",
    });
    await page.route(TREE_PACKAGE_TARBALL_URL, async (route) => {
        await route.fulfill({
            contentType: "application/octet-stream",
            body: Buffer.from(tarball),
        });
    });
    await openApp(page);
    await page.getByLabel("Source Code Tree", { exact: true }).check();
    await loadJson(page, { name: "demo", dependencies: { "tree-pkg": "1.0.0" } });
    await expect(shownPackageName(page)).toHaveText("demo");
    await page.getByRole("button", { name: "View tree", exact: true }).click();
    const sourceTree = page.locator(".source-tree");
    await sourceTree.getByRole("button", { name: "src" }).click();
    await sourceTree.getByRole("button", { name: "pad.js" }).click();
    await sourceTree.locator(".source-tree__content").waitFor();
    await waitForModalTransition(page);
    await page.screenshot({ path: "screenshots/13-source-tree.png" });
});

test("report - Generate report opens report preview", async ({ page }) => {
    await openApp(page);
    await loadJson(page, DEMO_PACKAGE_JSON);
    await page.getByRole("cell", { name: "left-pad", exact: true }).waitFor();
    await page.getByRole("button", { name: "Generate report" }).click();
    await page
        .locator(".report-dialog")
        .getByRole("heading", { name: "Dependency report: demo" })
        .waitFor();
    await waitForModalTransition(page);
    await page.screenshot({ path: "screenshots/14-report.png" });
});

test("network logs - settings menu opens request log", async ({ page }) => {
    await openApp(page);
    await loadJson(page, DEMO_PACKAGE_JSON);
    await page.getByRole("cell", { name: "left-pad", exact: true }).waitFor();
    await page.getByRole("button", { name: "Open settings" }).click();
    await page.getByRole("button", { name: "View network logs" }).click();
    await page.getByRole("dialog", { name: "Network logs" }).waitFor();
    await waitForModalTransition(page);
    await page.screenshot({ path: "screenshots/15-network-logs.png" });
});
