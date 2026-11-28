import { gunzip, parseTar } from "../utils/tarball";
import { buildFileTree, normalizePath } from "../utils/fileTree";
import type { FileTreeNode } from "../utils/fileTree";
import {
    fetchGithubTree,
    GITHUB_ENTRY_FOLDER,
    GITHUB_ENTRY_SUBMODULE,
    githubRawFileUrl,
} from "./github";
import { readBytesUpTo } from "../utils/bytes";
import { discardBody, fetchWithTimeout } from "./http";
import type { RequestSubject } from "./http";
import { BYTES_PER_MB, MAX_FILE_TREE_ENTRIES, MAX_VIEWED_FILE_BYTES } from "../constants";
import { t } from "../i18n";
import type { SourceTreeRef } from "../types";

export type SourceTree = {
    tree: FileTreeNode[];
    /** True when part of the tree is missing: GitHub caps large repos, and the app lists at most MAX_FILE_TREE_ENTRIES. */
    truncated: boolean;
    /** Reads one file's content as text. GitHub fetches lazily, one file per call. */
    readFile: (path: string) => Promise<string>;
};

/**
 * npm tarballs wrap every entry in one top-level folder, mostly "package/"
 * but named after the package in DefinitelyTyped ones ("node/" for
 * @types/node). npm drops that first segment whatever its name.
 */
const NPM_TARBALL_ROOT = /^[^/]*\//;

function fileTooLargeError(): Error {
    return new Error(t("errors.fileTooLarge", { megabytes: MAX_VIEWED_FILE_BYTES / BYTES_PER_MB }));
}

function assertViewableSize(bytes: number): void {
    if (bytes > MAX_VIEWED_FILE_BYTES) {
        throw fileTooLargeError();
    }
}

/**
 * Text of a raw file response, capped at MAX_VIEWED_FILE_BYTES while it
 * streams: the tree's listed size may be missing or differ from what the
 * raw host sends.
 */
async function readViewableText(response: Response): Promise<string> {
    if (!response.body) {
        return response.text();
    }
    const bytes = await readBytesUpTo(response.body, MAX_VIEWED_FILE_BYTES);
    if (!bytes) {
        throw fileTooLargeError();
    }
    return new TextDecoder().decode(bytes);
}

/**
 * `subject` tags the tree download and each lazy file fetch. `signal` stops
 * the npm tarball download, the one big transfer, once nobody waits for it.
 */
export async function fetchSourceTree(
    ref: SourceTreeRef,
    subject: RequestSubject | null = null,
    signal: AbortSignal | null = null,
): Promise<SourceTree> {
    return ref.provider === "npm"
        ? fetchNpmSourceTree(ref.tarballUrl, subject, signal)
        : fetchGithubSourceTree(ref.owner, ref.repo, ref.tag, subject);
}

async function fetchNpmSourceTree(
    tarballUrl: string,
    subject: RequestSubject | null,
    signal: AbortSignal | null,
): Promise<SourceTree> {
    const response = await fetchWithTimeout(tarballUrl, { signal }, subject);
    if (!response.ok) {
        discardBody(response);
        throw new Error(t("errors.tarballDownload", { status: response.status }));
    }
    // 204/205 answers and some proxies succeed without a body.
    if (!response.body) {
        throw new Error(t("errors.tarballCorrupt"));
    }
    const rawTar = await gunzip(response.body);
    const allEntries = parseTar(rawTar)
        .map((entry) => ({
            ...entry,
            path: normalizePath(entry.path.replace(NPM_TARBALL_ROOT, "")),
        }))
        .filter((entry) => entry.path !== "");
    const entries = allEntries.slice(0, MAX_FILE_TREE_ENTRIES);
    const contentByPath = new Map(
        entries.filter((e) => e.type === "file").map((e) => [e.path, e.content]),
    );
    return {
        tree: buildFileTree(entries),
        truncated: allEntries.length > MAX_FILE_TREE_ENTRIES,
        readFile: async (path) => {
            const content = contentByPath.get(path);
            if (!content) {
                throw new Error(t("errors.tarballFileMissing", { path }));
            }
            assertViewableSize(content.length);
            return new TextDecoder().decode(content);
        },
    };
}

async function fetchGithubSourceTree(
    owner: string,
    repo: string,
    tag: string,
    subject: RequestSubject | null,
): Promise<SourceTree> {
    const encodedTag = encodeURIComponent(tag);
    const githubTree = await fetchGithubTree(owner, repo, tag, subject);
    const allEntries = githubTree.entries
        .filter((entry) => entry.type !== GITHUB_ENTRY_SUBMODULE)
        .map((entry) => ({
            path: entry.path,
            type: entry.type === GITHUB_ENTRY_FOLDER ? ("directory" as const) : ("file" as const),
            size: entry.size ?? 0,
        }));
    const entries = allEntries.slice(0, MAX_FILE_TREE_ENTRIES);
    const sizeByPath = new Map(entries.map((entry) => [entry.path, entry.size]));
    return {
        tree: buildFileTree(entries),
        truncated: githubTree.truncated || allEntries.length > MAX_FILE_TREE_ENTRIES,
        readFile: async (path) => {
            assertViewableSize(sizeByPath.get(path) ?? 0);
            const fileResponse = await fetchWithTimeout(
                githubRawFileUrl(owner, repo, encodedTag, path),
                {},
                subject,
            );
            if (!fileResponse.ok) {
                discardBody(fileResponse);
                throw new Error(t("errors.fileContentFetch", { status: fileResponse.status }));
            }
            return readViewableText(fileResponse);
        },
    };
}
