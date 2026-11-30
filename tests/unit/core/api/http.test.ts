import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import {
    fetchJson,
    fetchText,
    fetchWithTimeout,
    findFirstFound,
    HttpError,
    observeRequests,
    proxiedUrl,
} from "../../../../src/core/api/http";
import type { ObservedRequest } from "../../../../src/core/api/http";
import { MAX_SOURCE_TEXT_BYTES } from "../../../../src/core/constants";
import { settle } from "../../../../src/core/utils/async/settle";
import { coreSettings } from "../../../helpers/core";
import {
    HTTP_STATUS,
    expectBodyCancelled,
    jsonResponse,
    statusResponse,
    stubFetchSized,
    stubFetchStreamed,
    stubFetchWith,
} from "../../../helpers/fetchMock";
import { REQUEST_URL, subjectOf } from "../../../helpers/requests";

describe("findFirstFound", () => {
    it("skips 404 candidates, returns first found", async () => {
        stubFetchWith((url) => jsonResponse({}, url.endsWith("/b")));

        const found = await findFirstFound(["a", "b", "c"], (c) => `https://x/${c}`);

        expect(found?.candidate).toBe("b");
    });

    it("returns null when every candidate 404s", async () => {
        stubFetchWith(() => jsonResponse(null, false));

        expect(await findFirstFound(["a"], (c) => c)).toBeNull();
    });

    it("throws on non-404 failure without trying next candidate", async () => {
        const fetchMock = stubFetchWith(() => statusResponse(HTTP_STATUS.serverError));

        await expect(findFirstFound(["a", "b"], (c) => `https://x/${c}`)).rejects.toThrow("500");
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

describe("fetchJson", () => {
    it("returns null on 404", async () => {
        stubFetchWith(() => jsonResponse(null, false));

        expect(await fetchJson(REQUEST_URL)).toBeNull();
    });

    it("throws HttpError with status on other failure", async () => {
        stubFetchWith(() => statusResponse(HTTP_STATUS.tooManyRequests));

        const result = await settle(() => fetchJson(REQUEST_URL));

        expect(result.ok).toBe(false);
        expect(!result.ok && result.error).toBeInstanceOf(HttpError);
        expect(!result.ok && result.error).toMatchObject({
            status: HTTP_STATUS.tooManyRequests,
            message: "Request failed with status 429",
        });
    });
});

describe("unread body", () => {
    it.each([
        ["fetchJson 404", HTTP_STATUS.notFound, () => fetchJson(REQUEST_URL)],
        ["fetchJson 500", HTTP_STATUS.serverError, () => fetchJson(REQUEST_URL)],
        ["fetchText 500", HTTP_STATUS.serverError, () => fetchText(REQUEST_URL)],
        [
            "findFirstFound 404",
            HTTP_STATUS.notFound,
            () => findFirstFound(["a"], (c) => `https://a.test/${c}`),
        ],
        [
            "findFirstFound 500",
            HTTP_STATUS.serverError,
            () => findFirstFound(["a"], (c) => `https://a.test/${c}`),
        ],
    ])("gets cancelled on %s", async (_label, status, request) => {
        const cancelSource = stubFetchStreamed(status);

        await settle(request);

        await expectBodyCancelled(cancelSource);
    });
});

describe("fetchText", () => {
    it("returns body of MAX_SOURCE_TEXT_BYTES", async () => {
        stubFetchSized(MAX_SOURCE_TEXT_BYTES);

        expect((await fetchText(REQUEST_URL)).length).toBe(MAX_SOURCE_TEXT_BYTES);
    });

    it("throws + cancels endless body past MAX_SOURCE_TEXT_BYTES", async () => {
        const cancelSource = stubFetchSized(Infinity);

        await expect(fetchText(REQUEST_URL)).rejects.toThrow("larger than 10 MB");
        expect(cancelSource).toHaveBeenCalled();
    });

    it("drops leading BOM, as Response text does", async () => {
        stubFetchWith(() => new Response("\uFEFF{}"));

        expect(await fetchText(REQUEST_URL)).toBe("{}");
    });
});

describe("proxiedUrl", () => {
    it("returns url unchanged for empty proxy", () => {
        expect(proxiedUrl(REQUEST_URL, "")).toBe(REQUEST_URL);
    });

    it("prefixes url when proxy has no placeholder", () => {
        expect(proxiedUrl(REQUEST_URL, "https://p.test/")).toBe(`https://p.test/${REQUEST_URL}`);
    });

    it("puts encoded url at {url} placeholder", () => {
        expect(proxiedUrl("https://a.test/x?y=1", "https://p.test/?u={url}")).toBe(
            "https://p.test/?u=https%3A%2F%2Fa.test%2Fx%3Fy%3D1",
        );
    });
});

describe("fetchWithTimeout", () => {
    it("routes request through proxy", async () => {
        const fetchMock = stubFetchWith(() => jsonResponse({}));
        coreSettings.proxyUrl = "https://p.test/";

        await fetchWithTimeout(REQUEST_URL);

        expect(fetchMock).toHaveBeenCalledWith(`https://p.test/${REQUEST_URL}`, expect.anything());
    });

    it("bypasses proxy for authorized request", async () => {
        const fetchMock = stubFetchWith(() => jsonResponse({}));
        coreSettings.proxyUrl = "https://p.test/";

        await fetchWithTimeout("https://api.github.com/x", {
            headers: { Authorization: "Bearer t" },
        });

        expect(fetchMock).toHaveBeenCalledWith("https://api.github.com/x", expect.anything());
    });

    it("aborts request after coreSettings.fetchTimeoutMs", async () => {
        const fetchMock = vi.fn(
            (_url: string, init: RequestInit) =>
                new Promise((_resolve, reject) => {
                    init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
                }),
        );
        vi.stubGlobal("fetch", fetchMock);
        coreSettings.fetchTimeoutMs = 5;

        await expect(fetchWithTimeout(REQUEST_URL)).rejects.toThrow(
            expect.objectContaining({ name: "TimeoutError" }),
        );
    });

    it("aborts request once caller signal aborts", async () => {
        const fetchMock = vi.fn(
            (_url: string, init: RequestInit) =>
                new Promise((_resolve, reject) => {
                    init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
                }),
        );
        vi.stubGlobal("fetch", fetchMock);
        const caller = new AbortController();

        const request = fetchWithTimeout(REQUEST_URL, { signal: caller.signal });
        caller.abort();

        await expect(request).rejects.toThrow(expect.objectContaining({ name: "AbortError" }));
    });

    it("sends referrer origin only", async () => {
        const fetchMock = stubFetchWith(() => jsonResponse({}));

        await fetchWithTimeout(REQUEST_URL);

        expect(fetchMock).toHaveBeenCalledWith(
            REQUEST_URL,
            expect.objectContaining({ referrerPolicy: "strict-origin" }),
        );
    });

    it("keeps caller method and body", async () => {
        const fetchMock = stubFetchWith(() => jsonResponse({}));

        await fetchWithTimeout(REQUEST_URL, { method: "POST", body: "{}" });

        expect(fetchMock).toHaveBeenCalledWith(
            REQUEST_URL,
            expect.objectContaining({ method: "POST", body: "{}" }),
        );
    });

    it.each([REQUEST_URL, "https://api.github.com.a.test/x", "http://api.github.com/x"])(
        "throws for authorized request to %s",
        async (url) => {
            const fetchMock = stubFetchWith(() => jsonResponse({}));

            await expect(
                fetchWithTimeout(url, { headers: { authorization: "Bearer t" } }),
            ).rejects.toThrow("GitHub token");
            expect(fetchMock).not.toHaveBeenCalled();
        },
    );
});

describe("observeRequests", () => {
    const SUBJECT = subjectOf(["left-pad"], ["gitStars"]);
    let requests: ObservedRequest[] = [];
    let handle = { respond: vi.fn(), fail: vi.fn(), measure: vi.fn() };
    let stopObserving = () => {};

    beforeEach(() => {
        requests = [];
        handle = { respond: vi.fn(), fail: vi.fn(), measure: vi.fn() };
        stopObserving = observeRequests((request) => {
            requests.push(request);
            return handle;
        });
    });

    afterEach(() => {
        stopObserving();
    });

    it("passes method, url, subject to observer", async () => {
        stubFetchWith(() => jsonResponse({}));

        await fetchWithTimeout(REQUEST_URL, { method: "POST" }, SUBJECT);

        expect(requests).toHaveLength(1);
        expect(requests[0]).toMatchObject({
            method: "POST",
            url: REQUEST_URL,
            subject: SUBJECT,
        });
    });

    it("defaults method to GET, subject to null", async () => {
        stubFetchWith(() => jsonResponse({}));

        await fetchWithTimeout(REQUEST_URL);

        expect(requests[0]).toMatchObject({ method: "GET", subject: null });
    });

    it("calls respond with returned response", async () => {
        stubFetchWith(() => jsonResponse({}));

        const response = await fetchWithTimeout(REQUEST_URL);

        expect(handle.respond).toHaveBeenCalledWith(response);
        expect(handle.fail).not.toHaveBeenCalled();
    });

    it("calls measure with body size once caller reads body", async () => {
        stubFetchWith(() => new Response("hello"));

        const response = await fetchWithTimeout(REQUEST_URL);

        expect(handle.measure).not.toHaveBeenCalled();
        expect(await response.text()).toBe("hello");
        expect(handle.measure).toHaveBeenCalledWith(5);
    });

    it("forwards body cancel to source, skips measure", async () => {
        const cancelSource = vi.fn();
        const source = new ReadableStream<Uint8Array>({
            pull(controller) {
                controller.enqueue(new Uint8Array(1024));
            },
            cancel: cancelSource,
        });
        stubFetchWith(() => new Response(source));

        const response = await fetchWithTimeout(REQUEST_URL);
        const reader = response.body!.getReader();
        await reader.read();
        await reader.cancel();

        await expectBodyCancelled(cancelSource);
        expect(handle.measure).not.toHaveBeenCalled();
    });

    it("calls fail when body breaks off mid-read", async () => {
        const error = new Error("connection reset");
        let pulls = 0;
        const source = new ReadableStream<Uint8Array>({
            pull(controller) {
                pulls++;
                if (pulls > 1) {
                    controller.error(error);
                    return;
                }
                controller.enqueue(new Uint8Array(8));
            },
        });
        stubFetchWith(() => new Response(source));

        const response = await fetchWithTimeout(REQUEST_URL);

        await expect(response.text()).rejects.toThrow("connection reset");
        expect(handle.respond).toHaveBeenCalled();
        expect(handle.fail).toHaveBeenCalledWith(error);
        expect(handle.measure).not.toHaveBeenCalled();
    });

    it("calls fail with error on network failure", async () => {
        const error = new Error("network down");
        stubFetchWith(() => {
            throw error;
        });

        await expect(fetchWithTimeout(REQUEST_URL)).rejects.toThrow("network down");
        expect(handle.fail).toHaveBeenCalledWith(error);
        expect(handle.respond).not.toHaveBeenCalled();
    });

    it("reports target url, not proxied one", async () => {
        stubFetchWith(() => jsonResponse({}));
        coreSettings.proxyUrl = "https://p.test/";

        await fetchWithTimeout(REQUEST_URL);

        expect(requests[0].url).toBe(REQUEST_URL);
    });

    it("receives subject from fetchJson", async () => {
        stubFetchWith(() => jsonResponse({}));

        await fetchJson(REQUEST_URL, {}, SUBJECT);

        expect(requests[0].subject).toBe(SUBJECT);
    });

    it("receives subject from findFirstFound for every candidate", async () => {
        stubFetchWith((url) => jsonResponse({}, url.endsWith("/b")));

        await findFirstFound(["a", "b"], (c) => `https://x/${c}`, {}, SUBJECT);

        expect(requests.map((r) => r.subject)).toEqual([SUBJECT, SUBJECT]);
    });

    it("calls no observer when token host guard throws", async () => {
        await expect(
            fetchWithTimeout(REQUEST_URL, { headers: { Authorization: "Bearer t" } }),
        ).rejects.toThrow("GitHub token");
        expect(requests).toHaveLength(0);
    });

    it("stops notifying after unsubscribe", async () => {
        stubFetchWith(() => jsonResponse({}));
        stopObserving();

        await fetchWithTimeout(REQUEST_URL);

        expect(requests).toHaveLength(0);
    });

    describe("replay", () => {
        const URL_GITHUB = "https://api.github.com/x";

        async function sendAuthorized(fetchMock: ReturnType<typeof vi.fn>) {
            vi.stubGlobal("fetch", fetchMock);
            coreSettings.githubToken = "old";
            await fetchWithTimeout(URL_GITHUB, {
                headers: { Accept: "json", Authorization: "Bearer old" },
            });
            fetchMock.mockClear();
        }

        function replayedHeaders(fetchMock: ReturnType<typeof vi.fn>): Headers {
            const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
            return new Headers(init.headers);
        }

        it("sends no Authorization once token purged", async () => {
            const fetchMock = vi.fn(async () => jsonResponse({}));
            await sendAuthorized(fetchMock);
            coreSettings.githubToken = undefined;

            await requests[0].replay();

            expect(replayedHeaders(fetchMock).has("Authorization")).toBe(false);
            expect(replayedHeaders(fetchMock).get("Accept")).toBe("json");
        });

        it("sends current token", async () => {
            const fetchMock = vi.fn(async () => jsonResponse({}));
            await sendAuthorized(fetchMock);
            coreSettings.githubToken = "new";

            await requests[0].replay();

            expect(replayedHeaders(fetchMock).get("Authorization")).toBe("Bearer new");
        });

        it("adds no token to originally anonymous request", async () => {
            const fetchMock = stubFetchWith(() => jsonResponse({}));
            await fetchWithTimeout(URL_GITHUB);
            coreSettings.githubToken = "new";
            fetchMock.mockClear();

            await requests[0].replay();

            expect(replayedHeaders(fetchMock).has("Authorization")).toBe(false);
        });

        it("drops caller signal, so replay after abort still sends", async () => {
            const fetchMock = stubFetchWith(() => jsonResponse({}));
            const caller = new AbortController();
            await fetchWithTimeout(REQUEST_URL, { signal: caller.signal });
            caller.abort();
            fetchMock.mockClear();

            await requests[0].replay();

            const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
            expect(init.signal!.aborted).toBe(false);
        });

        it("reports replayed request with same subject", async () => {
            stubFetchWith(() => jsonResponse({}));
            await fetchWithTimeout(REQUEST_URL, {}, SUBJECT);

            await requests[0].replay();

            expect(requests).toHaveLength(2);
            expect(requests[1]).toMatchObject({ url: REQUEST_URL, subject: SUBJECT });
        });
    });
});
