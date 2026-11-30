import { defineComponent, reactive, ref, useId } from "vue";
import { fetchGithubRateLimit } from "../../core/api/github";
import { clearPackageInfoCache } from "../../core/api/trackedLookup";
import { usePopover } from "../composables/usePopover";
import {
    GITHUB_TOKEN_PATTERN,
    SETTINGS_FONT_SCALES,
    SETTINGS_SPACE_SCALES,
    SETTINGS_THEMES,
} from "../constants";
import { MAX_CONFIG_INT } from "../../core/constants";
import { t } from "../../core/i18n";
import { isConfigInt } from "../../core/utils/configInt";
import { isProxyUrl } from "../../core/utils/url";
import { githubToken, settings } from "../settings";
import {
    isTokenStorageAvailable,
    purgeGithubToken,
    saveGithubToken,
} from "../utils/storage/githubTokenStorage";
import { clearLookups } from "../utils/storage/lookupStore";
import { formatPercent } from "../../core/utils/format/percent";
import { settle } from "../../core/utils/async/settle";
import IconCheck from "./icons/IconCheck.vue";
import IconGear from "./icons/IconGear.vue";
import IconGlobe from "./icons/IconGlobe.vue";
import IconKey from "./icons/IconKey.vue";
import IconMonitor from "./icons/IconMonitor.vue";
import IconScrollText from "./icons/IconScrollText.vue";
import IconTrash from "./icons/IconTrash.vue";

type SettingsIntKey = "fetchTimeoutMs" | "fetchConcurrency";

type SettingsScaleKey = "fontScale" | "spaceScale";

/** One settings input: the setting it edits, its label message and its element id suffix. */
type SettingsField<Key> = {
    key: Key;
    labelKey: string;
    idSuffix: string;
};

const SETTINGS_SCALE_FIELDS: (SettingsField<SettingsScaleKey> & { options: readonly number[] })[] =
    [
        {
            key: "fontScale",
            labelKey: "settings.display.fontSize",
            idSuffix: "font",
            options: SETTINGS_FONT_SCALES,
        },
        {
            key: "spaceScale",
            labelKey: "settings.display.padding",
            idSuffix: "space",
            options: SETTINGS_SPACE_SCALES,
        },
    ];

const SETTINGS_INT_FIELDS: SettingsField<SettingsIntKey>[] = [
    { key: "fetchTimeoutMs", labelKey: "settings.network.timeout", idSuffix: "timeout" },
    { key: "fetchConcurrency", labelKey: "settings.network.concurrency", idSuffix: "concurrency" },
];

/**
 * Gear button opening a dropdown with the GitHub token, network and
 * display settings. Escape closes it and refocuses the gear; a click
 * outside closes it. Network inputs commit on change, only when valid;
 * display selects write straight to `settings`. View network logs closes
 * the panel and emits `open-network-log`.
 */
export default defineComponent({
    components: { IconCheck, IconGear, IconGlobe, IconKey, IconMonitor, IconScrollText, IconTrash },
    emits: ["open-network-log"],
    setup(_props, { emit }) {
        const panelId = useId();
        const { isOpen, rootRef, triggerRef: gearRef } = usePopover();
        const tokenInputRef = ref<HTMLInputElement | null>(null);
        const tokenDraft = ref("");
        const tokenMessage = ref("");

        // Save and purge each write key + ciphertext in several steps; overlapping
        // runs (double submit, purge mid-save) could leave a key paired with
        // another run's ciphertext, or a saved token after its purge.
        const isTokenBusy = ref(false);
        const networkErrors = reactive({ proxyUrl: "", fetchTimeoutMs: "", fetchConcurrency: "" });

        /**
         * Purges the stored token and its in-memory copy. After a half-done
         * save this also drops the stale ciphertext beside the new key, so
         * memory matches what a reload would find. Cached and stored lookups
         * go too: fetched with the token, they may hold private repo data.
         * Memory goes first, so no lookup starts with the token while
         * IndexedDB clears.
         */
        async function forgetToken() {
            githubToken.value = undefined;
            clearPackageInfoCache();
            await Promise.all([purgeGithubToken(), clearLookups()]);
        }

        /** Runs `operation` unless another save or purge runs; it must never reject. */
        async function runTokenOperation(operation: () => Promise<void>) {
            if (isTokenBusy.value) {
                return;
            }
            isTokenBusy.value = true;
            await operation();
            isTokenBusy.value = false;
        }

        async function storeToken(token: string) {
            const result = await settle(() => saveGithubToken(token));
            if (!result.ok) {
                await forgetToken();
                tokenMessage.value = t("settings.token.saveFailed");
                return;
            }
            githubToken.value = token;
            tokenDraft.value = "";
            tokenMessage.value = t("settings.token.saved");
        }

        function saveToken() {
            const token = tokenDraft.value.trim();
            if (!GITHUB_TOKEN_PATTERN.test(token)) {
                tokenMessage.value = t("settings.token.invalidFormat");
                return;
            }
            return runTokenOperation(() => storeToken(token));
        }

        async function verifyToken() {
            const token = githubToken.value;

            // Verify button is disabled without a token.
            if (!token) {
                return;
            }
            tokenMessage.value = t("settings.token.verifying");
            const result = await settle(() => fetchGithubRateLimit(token));
            const isAnswerForReplacedToken = githubToken.value !== token;
            if (isAnswerForReplacedToken) {
                return;
            }
            if (!result.ok) {
                tokenMessage.value = t("settings.token.verifyFailed", {
                    error: result.error.message,
                });
                return;
            }
            tokenMessage.value = result.value
                ? t("settings.token.rateLimit", result.value)
                : t("settings.token.invalid");
        }

        function purgeToken() {
            return runTokenOperation(async () => {
                await forgetToken();
                tokenMessage.value = t("settings.token.purged");
                tokenInputRef.value?.focus();
            });
        }

        function commitProxy(event: Event) {
            const value = (event.target as HTMLInputElement).value.trim();
            if (!isProxyUrl(value)) {
                networkErrors.proxyUrl = t("settings.network.invalidProxy");
                return;
            }
            networkErrors.proxyUrl = "";
            settings.proxyUrl = value;
        }

        function commitInt(key: SettingsIntKey, event: Event) {
            const value = (event.target as HTMLInputElement).valueAsNumber;
            if (!isConfigInt(value)) {
                networkErrors[key] = t("settings.network.invalidInt", { max: MAX_CONFIG_INT });
                return;
            }
            networkErrors[key] = "";
            settings[key] = value;
        }

        function openNetworkLog() {
            isOpen.value = false;
            emit("open-network-log");
        }

        return {
            t,
            panelId,
            isOpen,
            rootRef,
            gearRef,
            githubToken,
            settings,
            isTokenStorageAvailable: isTokenStorageAvailable(),
            tokenInputRef,
            tokenDraft,
            tokenMessage,
            isTokenBusy,
            networkErrors,
            themes: SETTINGS_THEMES,
            scaleFields: SETTINGS_SCALE_FIELDS,
            intFields: SETTINGS_INT_FIELDS,
            formatPercent,
            saveToken,
            verifyToken,
            purgeToken,
            commitProxy,
            commitInt,
            openNetworkLog,
        };
    },
});
