import { describe, it, expect, afterEach } from "vitest";
import { nextTick } from "vue";
import { STORAGE_KEY_SETTINGS } from "../../../src/app/constants";
import {
    SETTINGS_DEFAULTS,
    loadSettings,
    resolveColorScheme,
    settings,
} from "../../../src/app/settings";
import { resetSettings } from "../../helpers/settings";

describe("loadSettings", () => {
    it("returns defaults when nothing stored", () => {
        localStorage.removeItem(STORAGE_KEY_SETTINGS);

        expect(loadSettings()).toEqual(SETTINGS_DEFAULTS);
    });

    it("returns defaults for non-object JSON", () => {
        localStorage.setItem(STORAGE_KEY_SETTINGS, '"oops"');

        expect(loadSettings()).toEqual(SETTINGS_DEFAULTS);
    });

    it("keeps valid fields, falls back per invalid field", () => {
        localStorage.setItem(
            STORAGE_KEY_SETTINGS,
            JSON.stringify({
                proxyUrl: "javascript:alert(1)",
                fetchTimeoutMs: 1000,
                fetchConcurrency: 2.5,
                theme: "neon",
                fontScale: 1.25,
                spaceScale: 3,
            }),
        );

        expect(loadSettings()).toEqual({
            ...SETTINGS_DEFAULTS,
            fetchTimeoutMs: 1000,
            fontScale: 1.25,
        });
    });

    it("drops unknown fields", () => {
        localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify({ githubToken: "x" }));

        expect(loadSettings()).not.toHaveProperty("githubToken");
    });
});

describe("loadSettings proxy", () => {
    it("drops stored proxy with credentials", () => {
        localStorage.setItem(
            STORAGE_KEY_SETTINGS,
            JSON.stringify({ proxyUrl: "https://u:p@p.test/" }),
        );

        expect(loadSettings().proxyUrl).toBe("");
    });
});

describe("settings", () => {
    it("persists every change as JSON", async () => {
        settings.proxyUrl = "https://proxy.example/";
        await nextTick();

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY_SETTINGS)!)).toEqual({
            ...SETTINGS_DEFAULTS,
            proxyUrl: "https://proxy.example/",
        });
    });
});

describe("settings saved in other tab", () => {
    afterEach(() => {
        resetSettings();
        localStorage.clear();
    });

    it("takes over stored settings on storage event", () => {
        const otherTab = { ...SETTINGS_DEFAULTS, theme: "light", fetchConcurrency: 2 };
        localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(otherTab));

        window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY_SETTINGS }));

        expect({ ...settings }).toEqual(otherTab);
    });

    it("keeps other tab change on next own save", async () => {
        localStorage.setItem(
            STORAGE_KEY_SETTINGS,
            JSON.stringify({ ...SETTINGS_DEFAULTS, theme: "light" }),
        );
        window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY_SETTINGS }));

        settings.fetchConcurrency = 3;
        await nextTick();

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY_SETTINGS)!)).toMatchObject({
            theme: "light",
            fetchConcurrency: 3,
        });
    });

    it("ignores storage event of other key", () => {
        localStorage.setItem(
            STORAGE_KEY_SETTINGS,
            JSON.stringify({ ...SETTINGS_DEFAULTS, theme: "light" }),
        );

        window.dispatchEvent(new StorageEvent("storage", { key: "other" }));

        expect(settings.theme).toBe(SETTINGS_DEFAULTS.theme);
    });
});

describe("resolveColorScheme", () => {
    it.each([
        ["green", false, "dark"],
        ["green", true, "dark"],
        ["light", false, "light"],
        ["light", true, "light"],
        ["system", false, "dark"],
        ["system", true, "light"],
    ] as const)("%s theme, prefers light %s -> %s", (theme, prefersLight, expected) => {
        expect(resolveColorScheme(theme, prefersLight)).toBe(expected);
    });
});
