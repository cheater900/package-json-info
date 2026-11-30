import { computed, reactive, ref, shallowReactive } from "vue";
import { observeRequests } from "../../core/api/http";
import type { ObservedRequest, RequestHandle, RequestSubject } from "../../core/api/http";
import { NETWORK_LOG_MAX_ENTRIES } from "../constants";
import { settle } from "../../core/utils/async/settle";

export type NetworkLogState = "pending" | "success" | "failure";

export type NetworkLogEntry = {
    id: number;
    method: string;

    /** Target URL, never the proxied one. */
    url: string;

    /** Epoch milliseconds. */
    startedAt: number;
    state: NetworkLogState;

    /** HTTP status; null while pending or when no response arrived. */
    status: number | null;

    /** Decoded body size; null until the app reads the whole body, or when it never does. */
    sizeBytes: number | null;

    /** Network error or timeout message, also when the body breaks off; null otherwise. */
    error: string | null;

    /** Subject's root package when sent: later callers of a shared lookup change the subject's. */
    package: string | null;
    subject: RequestSubject | null;
    replay: () => Promise<Response>;
};

type NetworkLogSummary = {
    total: number;
    success: number;
    failure: number;
    pending: number;
};

/** Every logged request this page load, oldest first, at most NETWORK_LOG_MAX_ENTRIES. */
export const networkLogEntries = shallowReactive<NetworkLogEntry[]>([]);

/**
 * Requests since the last moment none was pending, oldest first, at most
 * NETWORK_LOG_MAX_ENTRIES. Same entry objects as `networkLogEntries`.
 */
export const networkLogBatch = shallowReactive<NetworkLogEntry[]>([]);

/** Batches started this page load; unlike `networkLogBatch[0]`, cap trims leave it alone. */
export const networkLogBatchCount = ref(0);

function summarizeNetworkLog(entries: NetworkLogEntry[]): NetworkLogSummary {
    const summary = { total: entries.length, success: 0, failure: 0, pending: 0 };
    for (const entry of entries) {
        summary[entry.state]++;
    }
    return summary;
}

export const networkLogSummary = computed(() => summarizeNetworkLog(networkLogEntries));

export const networkLogBatchSummary = computed(() => summarizeNetworkLog(networkLogBatch));

let nextEntryId = 1;

/** Caps the list: one package.json can start more requests than the cap in one batch. */
function pushCapped(entries: NetworkLogEntry[], entry: NetworkLogEntry): void {
    entries.push(entry);
    if (entries.length > NETWORK_LOG_MAX_ENTRIES) {
        entries.splice(0, entries.length - NETWORK_LOG_MAX_ENTRIES);
    }
}

/** Any non-2xx answer, 404 included, counts as failure. */
function logRequest(request: ObservedRequest): RequestHandle {
    const entry: NetworkLogEntry = reactive({
        id: nextEntryId++,
        method: request.method,
        url: request.url,
        startedAt: Date.now(),
        state: "pending",
        status: null,
        sizeBytes: null,
        error: null,
        package: request.subject?.package ?? null,
        subject: request.subject,
        replay: request.replay,
    });
    pushCapped(networkLogEntries, entry);
    if (networkLogBatchSummary.value.pending === 0) {
        networkLogBatch.splice(0);
        networkLogBatchCount.value++;
    }
    pushCapped(networkLogBatch, entry);
    return {
        respond(response) {
            entry.state = response.ok ? "success" : "failure";
            entry.status = response.status;
        },
        fail(error) {
            entry.state = "failure";
            entry.error = error.message;
        },
        measure(sizeBytes) {
            entry.sizeBytes = sizeBytes;
        },
    };
}

/** Starts logging every request sent through fetchWithTimeout. Returns the stop function. */
export function startNetworkLog(): () => void {
    return observeRequests(logRequest);
}

/**
 * Sends `entry`'s request again; the outcome shows up as a new entry. The
 * body is drained without keeping it, so the new entry gets its size.
 */
export function replayRequest(entry: NetworkLogEntry): void {
    void settle(async () => {
        const response = await entry.replay();
        await response.body?.pipeTo(new WritableStream());
    });
}
