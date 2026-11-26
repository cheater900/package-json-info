import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { fetchPackageInfo } from "../../../src/core/api/npmPackage";
import SettingsMenu from "../../../src/app/components/SettingsMenu.vue";
import { STORAGE_KEY_GITHUB_TOKEN } from "../../../src/app/constants";
import { SETTINGS_DEFAULTS, githubToken, settings } from "../../../src/app/settings";
import { loadLookup, saveLookup } from "../../../src/app/utils/lookupStore";
import {
    HTTP_STATUS,
    countFetchCalls,
    jsonResponse,
    statusResponse,
    stubFetchByUrl,
    stubFetchWith,
} from "../../helpers/fetchMock";
import { resetSettings } from "../../helpers/settings";
import { stubIndexedDb } from "../../helpers/indexedDb";
import {
    githubRateLimitBody,
    githubRateLimitText,
    githubTokenFixture as TOKEN,
} from "../../fixtures/github";
import { buttonWithText } from "../../helpers/wrapper";

function mountMenu() {
    return mount(SettingsMenu, { attachTo: document.body });
}

async function saveToken(wrapper: ReturnType<typeof mountMenu>, token: string) {
    await wrapper.find('input[type="password"]').setValue(token);
    await wrapper.find("form").trigger("submit");
    // WebCrypto and IndexedDB settle outside the microtask queue.
    await vi.waitFor(() => expect(wrapper.find('[role="status"]').exists()).toBe(true));
}

beforeEach(() => {
    stubIndexedDb();
    localStorage.clear();
});

afterEach(() => {
    resetSettings();
    document.body.innerHTML = "";
});

describe("SettingsMenu dropdown", () => {
    it("gear toggles panel and aria-expanded", async () => {
        const wrapper = mountMenu();
        const gear = wrapper.find(".settings-menu__gear");
        const panel = wrapper.find('[role="dialog"]');
        expect(panel.isVisible()).toBe(false);

        await gear.trigger("click");

        expect(panel.isVisible()).toBe(true);
        expect(gear.attributes("aria-expanded")).toBe("true");
        await gear.trigger("click");
        expect(panel.isVisible()).toBe(false);
    });

    it("closes on Escape, refocuses gear", async () => {
        const wrapper = mountMenu();
        const gear = wrapper.find(".settings-menu__gear");
        await gear.trigger("click");

        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        await flushPromises();

        expect(wrapper.find('[role="dialog"]').isVisible()).toBe(false);
        expect(document.activeElement).toBe(gear.element);
    });

    it("closes on pointerdown outside, stays open on inside", async () => {
        const wrapper = mountMenu();
        await wrapper.find(".settings-menu__gear").trigger("click");
        const panel = wrapper.find('[role="dialog"]');

        panel.element.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        await flushPromises();
        expect(panel.isVisible()).toBe(true);

        document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        await flushPromises();
        expect(panel.isVisible()).toBe(false);
    });

    it("removes window listeners on unmount", async () => {
        const removeListener = vi.spyOn(window, "removeEventListener");

        mountMenu().unmount();

        expect(removeListener).toHaveBeenCalledWith("keydown", expect.any(Function));
        expect(removeListener).toHaveBeenCalledWith("pointerdown", expect.any(Function));
    });
});

describe("SettingsMenu token", () => {
    it("shows badge and set indicator only with token", async () => {
        const wrapper = mountMenu();
        const gear = wrapper.find(".settings-menu__gear");
        expect(wrapper.find(".settings-menu__badge").exists()).toBe(false);
        expect(gear.attributes("aria-label")).toBe("Open settings");
        expect(wrapper.text()).toContain("No token set");

        githubToken.value = TOKEN;
        await flushPromises();

        expect(wrapper.find(".settings-menu__badge").exists()).toBe(true);
        expect(gear.attributes("aria-label")).toBe("Open settings (GitHub token set)");
        expect(wrapper.text()).toContain("Token set");
    });

    it("rejects invalid token", async () => {
        const wrapper = mountMenu();

        await saveToken(wrapper, "bad token!");

        expect(githubToken.value).toBeUndefined();
        expect(wrapper.text()).toContain("only letters, digits and underscores");
        expect(localStorage.getItem(STORAGE_KEY_GITHUB_TOKEN)).toBeNull();
    });

    it("saves valid token encrypted, clears input", async () => {
        const wrapper = mountMenu();

        await saveToken(wrapper, TOKEN);

        expect(githubToken.value).toBe(TOKEN);
        expect(wrapper.find<HTMLInputElement>('input[type="password"]').element.value).toBe("");
        expect(localStorage.getItem(STORAGE_KEY_GITHUB_TOKEN)).not.toContain(TOKEN);
        expect(wrapper.text()).toContain("Token saved.");
    });

    it("ignores second save + purge while save runs", async () => {
        const generateKey = vi.spyOn(crypto.subtle, "generateKey");
        const wrapper = mountMenu();
        githubToken.value = "old_token";
        await wrapper.find('input[type="password"]').setValue(TOKEN);

        await wrapper.find("form").trigger("submit");
        await wrapper.find("form").trigger("submit");
        await buttonWithText(wrapper, "Purge").trigger("click");
        await vi.waitFor(() => expect(wrapper.text()).toContain("Token saved."));

        expect(generateKey).toHaveBeenCalledTimes(1);
        expect(githubToken.value).toBe(TOKEN);
        expect(buttonWithText(wrapper, "Purge").element.disabled).toBe(false);
    });

    it("purges old token when save fails midway", async () => {
        const wrapper = mountMenu();
        await saveToken(wrapper, TOKEN);
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new DOMException("quota", "QuotaExceededError");
        });

        await saveToken(wrapper, "github_pat_other");
        await vi.waitFor(() => expect(wrapper.text()).toContain("Any stored token was removed."));

        expect(githubToken.value).toBeUndefined();
        expect(localStorage.getItem(STORAGE_KEY_GITHUB_TOKEN)).toBeNull();
    });

    it("purges token, focuses token input", async () => {
        const wrapper = mountMenu();
        await saveToken(wrapper, TOKEN);

        await buttonWithText(wrapper, "Purge").trigger("click");
        await vi.waitFor(() => expect(wrapper.text()).toContain("Token purged."));

        expect(githubToken.value).toBeUndefined();
        expect(localStorage.getItem(STORAGE_KEY_GITHUB_TOKEN)).toBeNull();
        expect(document.activeElement).toBe(wrapper.find('input[type="password"]').element);
    });

    it("purge drops in-memory token before IndexedDB clears", async () => {
        const wrapper = mountMenu();
        await saveToken(wrapper, TOKEN);

        await buttonWithText(wrapper, "Purge").trigger("click");

        expect(githubToken.value).toBeUndefined();
        await vi.waitFor(() => expect(wrapper.text()).toContain("Token purged."));
    });

    it("purge drops cached and stored lookups", async () => {
        const fetchMock = stubFetchByUrl({ "api.npmjs.org/downloads": { downloads: 1 } });
        const downloadsOnly = { visibleColumns: new Set(["weeklyDownloads"]) };
        const wrapper = mountMenu();
        await saveToken(wrapper, TOKEN);
        await saveLookup("repoStars", "github.com/private/repo", 7);
        await fetchPackageInfo("purge-cache-pkg", "1.0.0", downloadsOnly);

        await buttonWithText(wrapper, "Purge").trigger("click");
        await vi.waitFor(() => expect(wrapper.text()).toContain("Token purged."));
        await fetchPackageInfo("purge-cache-pkg", "1.0.0", downloadsOnly);

        expect(await loadLookup("repoStars", "github.com/private/repo")).toBeUndefined();
        expect(countFetchCalls(fetchMock, "purge-cache-pkg")).toBe(2);
    });

    it("shows unavailable without IndexedDB", () => {
        vi.stubGlobal("indexedDB", undefined);

        const wrapper = mountMenu();

        expect(wrapper.text()).toContain("Token storage needs IndexedDB");
        expect(wrapper.find('input[type="password"]').exists()).toBe(false);
    });

    it("shows remaining / limit on verify", async () => {
        stubFetchWith(() => jsonResponse(githubRateLimitBody));
        const wrapper = mountMenu();
        githubToken.value = TOKEN;
        await flushPromises();

        await buttonWithText(wrapper, "Verify").trigger("click");
        await flushPromises();

        expect(wrapper.text()).toContain(githubRateLimitText);
    });

    it("drops verify result arriving after purge", async () => {
        let answerVerify = () => {};
        vi.stubGlobal(
            "fetch",
            vi.fn(
                () =>
                    new Promise((resolve) => {
                        answerVerify = () => resolve(jsonResponse(githubRateLimitBody));
                    }),
            ),
        );
        const wrapper = mountMenu();
        await saveToken(wrapper, TOKEN);

        await buttonWithText(wrapper, "Verify").trigger("click");
        await buttonWithText(wrapper, "Purge").trigger("click");
        await vi.waitFor(() => expect(wrapper.text()).toContain("Token purged."));
        answerVerify();
        await flushPromises();

        expect(wrapper.text()).toContain("Token purged.");
    });

    it("shows invalid on verify 401", async () => {
        stubFetchWith(() => statusResponse(HTTP_STATUS.unauthorized));
        const wrapper = mountMenu();
        githubToken.value = TOKEN;
        await flushPromises();

        await buttonWithText(wrapper, "Verify").trigger("click");
        await flushPromises();

        expect(wrapper.text()).toContain("GitHub rejected this token");
    });

    it("shows failure reason on verify server error", async () => {
        stubFetchWith(() => statusResponse(HTTP_STATUS.serverError));
        const wrapper = mountMenu();
        githubToken.value = TOKEN;
        await flushPromises();

        await buttonWithText(wrapper, "Verify").trigger("click");
        await flushPromises();

        expect(wrapper.text()).toContain(
            "Could not verify the token: Request failed with status 500",
        );
    });
});

describe("SettingsMenu display", () => {
    it("writes theme and scales to settings", async () => {
        const wrapper = mountMenu();
        const [theme, font, space] = wrapper.findAll("select");

        await theme.setValue("light");
        await font.setValue(1.25);
        await space.setValue(0.75);

        expect(settings).toMatchObject({ theme: "light", fontScale: 1.25, spaceScale: 0.75 });
    });
});

describe("SettingsMenu network", () => {
    it("commits valid proxy, rejects non-http proxy", async () => {
        const wrapper = mountMenu();
        const proxy = wrapper.find('input[type="url"]');

        await proxy.setValue("https://p.test/?u={url}");
        expect(settings.proxyUrl).toBe("https://p.test/?u={url}");

        await proxy.setValue("javascript:alert(1)");
        expect(settings.proxyUrl).toBe("https://p.test/?u={url}");
        expect(proxy.attributes("aria-invalid")).toBe("true");
        expect(wrapper.text()).toContain("Enter an http(s) URL");
    });

    it("rejects proxy with credentials", async () => {
        const wrapper = mountMenu();
        const proxy = wrapper.find('input[type="url"]');

        await proxy.setValue("https://u:p@p.test/");
        expect(settings.proxyUrl).not.toContain("u:p@");
        expect(proxy.attributes("aria-invalid")).toBe("true");
    });

    it("commits valid int, rejects zero and fraction", async () => {
        const wrapper = mountMenu();
        const [timeout, concurrency] = wrapper.findAll('input[type="number"]');

        await timeout.setValue("1000");
        expect(settings.fetchTimeoutMs).toBe(1000);

        await concurrency.setValue("0");
        await timeout.setValue("1.5");
        expect(settings.fetchConcurrency).toBe(SETTINGS_DEFAULTS.fetchConcurrency);
        expect(settings.fetchTimeoutMs).toBe(1000);
        expect(concurrency.attributes("aria-invalid")).toBe("true");
        expect(wrapper.text()).toContain("Enter a whole number");
    });

    it("view network logs closes panel, emits open-network-log", async () => {
        const wrapper = mountMenu();
        await wrapper.find(".settings-menu__gear").trigger("click");

        await buttonWithText(wrapper, "View network logs").trigger("click");

        expect(wrapper.find('[role="dialog"]').isVisible()).toBe(false);
        expect(wrapper.emitted("open-network-log")).toHaveLength(1);
    });
});
