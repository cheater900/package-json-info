import { z } from "zod";
import { JSON_INDENT, NPM_REGISTRY_URL, NPM_WEEKLY_DOWNLOADS_URL } from "../constants";
import { lenient } from "../utils/lenient";
import { NpmLicenseSchema } from "../utils/package/license";
import type { Lookup } from "../utils/async/memoizeLookup";
import { resolveRegistrySpec } from "../utils/package/npmSpec";
import { pinnedVersionOf } from "../utils/package/semver";
import { fetchJson } from "./http";
import { defineLookup, StoredCountSchema, trackedLookup } from "./trackedLookup";
import type { Requester } from "./trackedLookup";

const NpmVersionSchema = z
    .object({
        dependencies: lenient(z.record(z.string(), z.unknown())),
        license: lenient(NpmLicenseSchema),
        deprecated: lenient(z.string()),
        dist: lenient(z.object({ tarball: lenient(z.string()) })),
    })
    .catch({});

/** `versions` values stay raw: the drill-down shows a version's whole manifest. */
const NpmRegistrySchema = z
    .object({
        "dist-tags": lenient(z.object({ latest: lenient(z.string()) })),
        time: lenient(z.record(z.string(), lenient(z.string()))),
        repository: lenient(z.union([z.string(), z.object({ url: lenient(z.string()) })])),
        homepage: lenient(z.string()),
        versions: lenient(z.record(z.string(), z.unknown())),
        license: lenient(NpmLicenseSchema),
        maintainers: lenient(z.array(z.object({ name: lenient(z.string()) }).catch({}))),
    })
    .catch({});

/** A 404 answer (null) parses as empty too. */
const NpmDownloadsSchema = z.object({ downloads: lenient(z.number()) }).catch({});

const LOOKUP_REGISTRY = defineLookup("registry", NpmRegistrySchema.nullable());
const LOOKUP_WEEKLY_DOWNLOADS = defineLookup("weeklyDownloads", StoredCountSchema);

/** Own keys only, so a key like "constructor" can't read Object.prototype. */
function isOwnKey(record: object, key: string | null | undefined): key is string {
    return key != null && Object.hasOwn(record, key);
}

/**
 * Registry key `range` refers to: itself when published, else its leading
 * semver ("^1.2.3" -> "1.2.3") when published, else the latest version.
 */
function resolveVersionKey(npmData: NpmRegistryData | null, range: string): string | undefined {
    const versions = npmData?.versions ?? {};
    return [range, pinnedVersionOf(range), npmData?.["dist-tags"]?.latest].find((key) =>
        isOwnKey(versions, key),
    );
}

/** Raw manifest of the version `range` refers to; undefined when unpublished. */
function resolveVersionData(npmData: NpmRegistryData | null, range: string): unknown {
    const key = resolveVersionKey(npmData, range);
    return key ? npmData?.versions?.[key] : undefined;
}

/** Fields this app reads from the manifest of the version `range` refers to. */
export function versionDataOf(npmData: NpmRegistryData | null, range: string): NpmVersionData {
    return NpmVersionSchema.parse(resolveVersionData(npmData, range));
}

/** Publish time of registry key `key`; null when unpublished. */
export function publishTime(
    times: Record<string, string | undefined>,
    key: string | null | undefined,
): string | null {
    return isOwnKey(times, key) ? (times[key] ?? null) : null;
}

export function repositoryUrl(npmData: NpmRegistryData | null): string | undefined {
    const repository = npmData?.repository;
    return typeof repository === "string" ? repository : repository?.url;
}

export function maintainerNames(npmData: NpmRegistryData | null): string[] | null {
    const names = npmData?.maintainers?.map((m) => m.name).filter((n): n is string => Boolean(n));
    return names && names.length > 0 ? names : null;
}

/** `name` is the registry name; `requester.dependency` the row name aliasing it (often the same). */
export function fetchRegistryData(
    name: string,
    requester: Requester,
    columns: readonly string[],
): Promise<Lookup<NpmRegistryData | null>> {
    return trackedLookup(LOOKUP_REGISTRY, name, requester, columns, async (subject) => {
        const data = await fetchJson(
            `${NPM_REGISTRY_URL}/${encodeURIComponent(name)}`,
            {},
            subject,
        );
        return data == null ? null : NpmRegistrySchema.parse(data);
    });
}

export function fetchWeeklyDownloads(
    name: string,
    requester: Requester,
): Promise<Lookup<number | null>> {
    return trackedLookup(LOOKUP_WEEKLY_DOWNLOADS, name, requester, ["weeklyDownloads"], (subject) =>
        fetchJson(`${NPM_WEEKLY_DOWNLOADS_URL}/${encodeURIComponent(name)}`, {}, subject).then(
            (data) => NpmDownloadsSchema.parse(data).downloads ?? null,
        ),
    );
}

/**
 * Fetches a package version's manifest (npm's per-version registry data,
 * essentially its package.json) as JSON text, for the drill-down action.
 * Shares the registry cache, and its offline store, with fetchPackageInfo.
 *
 * @returns The package.json text, or null if the package/version is unknown.
 */
export async function fetchPackageJsonForVersion(
    name: string,
    version: string,
): Promise<string | null> {
    const { registryName, range } = resolveRegistrySpec(name, version);
    const registry = await fetchRegistryData(
        registryName,
        { dependency: name, rootPackage: null },
        [],
    );
    const versionData = resolveVersionData(registry.value, range);
    if (!versionData) {
        return null;
    }
    return JSON.stringify(versionData, null, JSON_INDENT);
}

export type NpmVersionData = z.infer<typeof NpmVersionSchema>;

type NpmRegistryData = z.infer<typeof NpmRegistrySchema>;
