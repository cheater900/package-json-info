import { describe, it, expect } from "vitest";
import { fetchSourceTree } from "../../../../src/core/api/sourceTree";
import { buildNpmTarball, buildTar, gzipToArrayBuffer } from "../../../fixtures/tarball";
import { coreSettings } from "../../../helpers/core";
import {
    HTTP_STATUS,
    binaryResponse,
    expectBodyCancelled,
    jsonResponse,
    statusResponse,
    streamedResponse,
    stubFetchStreamed,
    stubFetchWith,
    textResponse,
} from "../../../helpers/fetchMock";
import { recordRequests, subjectOf, subjectsOf } from "../../../helpers/requests";
import { githubTokenFixture } from "../../../fixtures/github";
import { MAX_FILE_TREE_ENTRIES, MAX_VIEWED_FILE_BYTES } from "../../../../src/core/constants";

const NPM_TREE_REF = {
    provider: "npm",
    tarballUrl: "https://registry.npmjs.org/x/-/x-1.0.0.tgz",
} as const;

const GITHUB_TREE_REF = { provider: "github", owner: "o", repo: "r", tag: "v1.0.0" } as const;

/** Fetch mock: git-trees API answers `treeBody`, raw file host answers `rawResponse`. */
function stubGithubFetch(treeBody: unknown, rawResponse: unknown = textResponse("content")) {
    const fetchMock = stubFetchWith((url) =>
        url.includes("api.github.com") ? jsonResponse(treeBody) : rawResponse,
    );
    return fetchMock;
}

describe("fetchSourceTree - npm provider", () => {
    it("downloads and decompresses tarball into browsable tree", async () => {
        const tarball = buildNpmTarball({
            "index.js": "module.exports = 1;",
            "src/helper.js": "export const x = 1;",
        });
        stubFetchWith(() => binaryResponse(tarball));

        const { tree, readFile } = await fetchSourceTree(NPM_TREE_REF);

        const names = tree.map((n) => n.name).sort();
        expect(names).toEqual(["index.js", "src"]);
        expect(await readFile("index.js")).toBe("module.exports = 1;");
        expect(await readFile("src/helper.js")).toBe("export const x = 1;");
    });

    it("strips tarball package/ prefix from paths", async () => {
        const tarball = buildNpmTarball({ "index.js": "x" });
        stubFetchWith(() => binaryResponse(tarball));

        const { tree } = await fetchSourceTree(NPM_TREE_REF);

        expect(tree[0].path).toBe("index.js");
    });

    it("strips root folder named other than package/", async () => {
        const tarball = gzipToArrayBuffer(
            new Uint8Array(
                buildTar([
                    { type: "directory", name: "node/" },
                    { name: "node/index.d.ts", content: "x" },
                ]),
            ),
        );
        stubFetchWith(() => binaryResponse(tarball));

        const { tree, readFile } = await fetchSourceTree(NPM_TREE_REF);

        expect(tree.map((node) => node.path)).toEqual(["index.d.ts"]);
        expect(await readFile("index.d.ts")).toBe("x");
    });

    it("reads file listed under repeated slashes by normalized path", async () => {
        const tarball = buildNpmTarball({ "/lib//a.js": "a" });
        stubFetchWith(() => binaryResponse(tarball));

        const { tree, readFile } = await fetchSourceTree(NPM_TREE_REF);

        expect(tree[0].children![0].path).toBe("lib/a.js");
        expect(await readFile("lib/a.js")).toBe("a");
    });

    it("throws on tarball download failure", async () => {
        stubFetchWith(() => statusResponse(HTTP_STATUS.notFound));

        await expect(
            fetchSourceTree({ provider: "npm", tarballUrl: "https://example.com/missing.tgz" }),
        ).rejects.toThrow(/404/);
    });

    it("cancels unread body on tarball download failure", async () => {
        const cancelSource = stubFetchStreamed(HTTP_STATUS.notFound);

        await fetchSourceTree(NPM_TREE_REF).catch(() => null);

        await expectBodyCancelled(cancelSource);
    });

    it("aborts tarball download once signal aborts", async () => {
        const fetchMock = stubFetchWith(() => statusResponse(HTTP_STATUS.notFound));
        const caller = new AbortController();
        await fetchSourceTree(NPM_TREE_REF, null, caller.signal).catch(() => undefined);

        caller.abort();

        const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
        expect(init.signal!.aborted).toBe(true);
    });

    it("throws corrupt-tarball error for 2xx response without body", async () => {
        stubFetchWith(() => new Response(null, { status: 204 }));

        await expect(fetchSourceTree(NPM_TREE_REF)).rejects.toThrow(/corrupt or incomplete/);
    });

    it("lists at most MAX_FILE_TREE_ENTRIES tarball entries, flags truncated", async () => {
        const files = Object.fromEntries(
            Array.from({ length: MAX_FILE_TREE_ENTRIES + 1 }, (_, i) => [`f${i}.js`, ""]),
        );
        const tarball = buildNpmTarball(files);
        stubFetchWith(() => binaryResponse(tarball));

        const { tree, truncated } = await fetchSourceTree(NPM_TREE_REF);

        expect(tree).toHaveLength(MAX_FILE_TREE_ENTRIES);
        expect(truncated).toBe(true);
    });

    it("readFile shows file at size cap, rejects file over it", async () => {
        const tarball = buildNpmTarball({
            "at-cap.txt": "x".repeat(MAX_VIEWED_FILE_BYTES),
            "over-cap.txt": "x".repeat(MAX_VIEWED_FILE_BYTES + 1),
        });
        stubFetchWith(() => binaryResponse(tarball));

        const { readFile } = await fetchSourceTree(NPM_TREE_REF);

        expect(await readFile("at-cap.txt")).toHaveLength(MAX_VIEWED_FILE_BYTES);
        await expect(readFile("over-cap.txt")).rejects.toThrow(
            "This file is larger than 2 MB, too large to show.",
        );
    });

    it("readFile rejects for path missing from tarball", async () => {
        const tarball = buildNpmTarball({ "index.js": "x" });
        stubFetchWith(() => binaryResponse(tarball));

        const { readFile } = await fetchSourceTree(NPM_TREE_REF);

        await expect(readFile("nope.js")).rejects.toThrow(
            "File not found in the downloaded tarball: nope.js",
        );
    });

    it("lists explicit empty directory, skips tarball root entry", async () => {
        const tarball = gzipToArrayBuffer(
            new Uint8Array(
                buildTar([
                    { type: "directory", name: "package/" },
                    { type: "directory", name: "package/empty/" },
                ]),
            ),
        );
        stubFetchWith(() => binaryResponse(tarball));

        const { tree } = await fetchSourceTree(NPM_TREE_REF);

        expect(tree).toEqual([
            { name: "empty", path: "empty", type: "directory", size: 0, children: [] },
        ]);
    });

    it("throws corrupt-tarball error for non-gzip download", async () => {
        stubFetchWith(() => binaryResponse(new TextEncoder().encode("<html>").buffer));

        await expect(fetchSourceTree(NPM_TREE_REF)).rejects.toThrow(/corrupt or incomplete/);
    });
});

describe("fetchSourceTree - github provider", () => {
    it("builds tree from git-trees API, fetches file content lazily", async () => {
        const fetchMock = stubFetchWith((url) => {
            if (url.includes("api.github.com")) {
                return jsonResponse({
                    tree: [
                        { path: "index.js", type: "blob", size: 10 },
                        { path: "src", type: "tree" },
                        { path: "src/helper.js", type: "blob", size: 5 },
                    ],
                });
            }
            if (url.includes("raw.githubusercontent.com")) {
                return textResponse("file content");
            }
            throw new Error(`unexpected url: ${url}`);
        });

        const { tree, readFile } = await fetchSourceTree({
            provider: "github",
            owner: "some-org",
            repo: "some-repo",
            tag: "v1.0.0",
        });

        expect(tree.map((n) => n.name).sort()).toEqual(["index.js", "src"]);
        expect(await readFile("index.js")).toBe("file content");
        // The tree call plus exactly one lazy content fetch - never one per file.
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("flags truncated tree", async () => {
        stubFetchWith(() =>
            jsonResponse({ tree: [{ path: "a.js", type: "blob" }], truncated: true }),
        );

        const { truncated } = await fetchSourceTree(GITHUB_TREE_REF);

        expect(truncated).toBe(true);
    });

    it("lists at most MAX_FILE_TREE_ENTRIES entries, flags truncated", async () => {
        const blobs = Array.from({ length: MAX_FILE_TREE_ENTRIES + 1 }, (_, i) => ({
            path: `f${i}.js`,
            type: "blob",
        }));
        stubGithubFetch({ tree: blobs });

        const { tree, truncated } = await fetchSourceTree(GITHUB_TREE_REF);

        expect(tree).toHaveLength(MAX_FILE_TREE_ENTRIES);
        expect(truncated).toBe(true);
    });

    it("tree at entry cap stays unflagged", async () => {
        const blobs = Array.from({ length: MAX_FILE_TREE_ENTRIES }, (_, i) => ({
            path: `f${i}.js`,
            type: "blob",
        }));
        stubGithubFetch({ tree: blobs });

        const { truncated } = await fetchSourceTree(GITHUB_TREE_REF);

        expect(truncated).toBe(false);
    });

    it("readFile rejects file listed over size cap without fetching it", async () => {
        const fetchMock = stubGithubFetch({
            tree: [
                { path: "big.bin", type: "blob", size: MAX_VIEWED_FILE_BYTES + 1 },
                { path: "ok.txt", type: "blob", size: MAX_VIEWED_FILE_BYTES },
            ],
        });
        const { readFile } = await fetchSourceTree(GITHUB_TREE_REF);

        await expect(readFile("big.bin")).rejects.toThrow(
            "This file is larger than 2 MB, too large to show.",
        );
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(await readFile("ok.txt")).toBe("content");
    });

    it("readFile rejects raw answer over size cap despite small listed size", async () => {
        stubGithubFetch(
            { tree: [{ path: "lying.txt", type: "blob", size: 1 }] },
            new Response("x".repeat(MAX_VIEWED_FILE_BYTES + 1)),
        );
        const { readFile } = await fetchSourceTree(GITHUB_TREE_REF);

        await expect(readFile("lying.txt")).rejects.toThrow(
            "This file is larger than 2 MB, too large to show.",
        );
    });

    it("readFile shows raw answer at size cap", async () => {
        const content = "x".repeat(MAX_VIEWED_FILE_BYTES);
        stubGithubFetch({ tree: [{ path: "max.txt", type: "blob" }] }, new Response(content));
        const { readFile } = await fetchSourceTree(GITHUB_TREE_REF);

        expect(await readFile("max.txt")).toBe(content);
    });

    it("omits submodule entries", async () => {
        stubFetchWith(() =>
            jsonResponse({
                tree: [
                    { path: "index.js", type: "blob", size: 1 },
                    { path: "vendor", type: "commit" },
                ],
            }),
        );

        const { tree } = await fetchSourceTree(GITHUB_TREE_REF);

        expect(tree.map((n) => n.name)).toEqual(["index.js"]);
    });

    it("returns empty tree for answer without tree", async () => {
        stubGithubFetch({});

        const { tree, truncated } = await fetchSourceTree(GITHUB_TREE_REF);

        expect(tree).toEqual([]);
        expect(truncated).toBe(false);
    });

    it("encodes tag and file path segments in request URLs", async () => {
        const fetchMock = stubGithubFetch({ tree: [{ path: "dir #1/a b?.js", type: "blob" }] });

        const { readFile } = await fetchSourceTree({ ...GITHUB_TREE_REF, tag: "release/1.0#x" });
        await readFile("dir #1/a b?.js");

        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
            "https://api.github.com/repos/o/r/git/trees/release%2F1.0%23x?recursive=1",
            "https://raw.githubusercontent.com/o/r/release%2F1.0%23x/dir%20%231/a%20b%3F.js",
        ]);
    });

    it("sends token to tree API, never to raw file host", async () => {
        coreSettings.githubToken = githubTokenFixture;
        const fetchMock = stubGithubFetch({ tree: [{ path: "a.js", type: "blob" }] });

        const { readFile } = await fetchSourceTree(GITHUB_TREE_REF);
        await readFile("a.js");

        const [treeInit, rawInit] = fetchMock.mock.calls.map(([, init]) => init);
        expect(new Headers(treeInit?.headers).get("Authorization")).toBe(
            `Bearer ${githubTokenFixture}`,
        );
        expect(new Headers(rawInit?.headers).has("Authorization")).toBe(false);
    });

    it("readFile throws with status on raw file failure", async () => {
        stubGithubFetch(
            { tree: [{ path: "a.js", type: "blob" }] },
            statusResponse(HTTP_STATUS.notFound),
        );

        const { readFile } = await fetchSourceTree(GITHUB_TREE_REF);

        await expect(readFile("a.js")).rejects.toThrow(
            "Could not fetch file contents (status 404).",
        );
    });

    it("readFile cancels unread body on raw file failure", async () => {
        const { response, cancelSource } = streamedResponse(HTTP_STATUS.notFound);
        stubGithubFetch({ tree: [{ path: "a.js", type: "blob" }] }, response);

        const { readFile } = await fetchSourceTree(GITHUB_TREE_REF);
        await readFile("a.js").catch(() => null);

        await expectBodyCancelled(cancelSource);
    });

    it("throws on tree request failure", async () => {
        stubFetchWith(() => statusResponse(HTTP_STATUS.notFound));

        await expect(fetchSourceTree(GITHUB_TREE_REF)).rejects.toThrow(/404/);
    });
});

describe("fetchSourceTree request subjects", () => {
    const SUBJECT = subjectOf(["x"], ["sourceCodeTree"]);

    it("tags tarball download with subject", async () => {
        stubFetchWith(() => binaryResponse(buildNpmTarball({ "index.js": "x" })));
        const recorder = recordRequests();

        await fetchSourceTree(NPM_TREE_REF, SUBJECT);
        recorder.stop();

        expect(subjectsOf(recorder.requests, NPM_TREE_REF.tarballUrl)).toEqual([SUBJECT]);
    });

    it("tags tree request and lazy file fetch with subject", async () => {
        stubGithubFetch({ tree: [{ path: "index.js", type: "blob", size: 1 }] });
        const recorder = recordRequests();

        const { readFile } = await fetchSourceTree(GITHUB_TREE_REF, SUBJECT);
        await readFile("index.js");
        recorder.stop();

        expect(subjectsOf(recorder.requests, "api.github.com")).toEqual([SUBJECT]);
        expect(subjectsOf(recorder.requests, "raw.githubusercontent.com")).toEqual([SUBJECT]);
    });
});
