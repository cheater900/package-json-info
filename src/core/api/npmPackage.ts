import { z } from "zod";
import type {
    DependencyRow,
    FailedLookups,
    PackageInfo,
    PackageInput,
    SourceTreeRef,
} from "../types";
import { GITHUB_HOST } from "../constants";
import { isVersionOutdated, pinnedVersionOf } from "../utils/package/semver";
import { computeHealthScore } from "../utils/health/healthScore";
import { extractLicense } from "../utils/package/license";
import { fresh, oldestStaleSince } from "../utils/async/memoizeLookup";
import type { Lookup } from "../utils/async/memoizeLookup";
import { resolveRegistrySpec } from "../utils/package/npmSpec";
import { settle } from "../utils/async/settle";
import { isHttpUrl } from "../utils/url";
import { normaliseRepoUrl, parseRepoSlug, repoSlugKey, repoWebUrl } from "../utils/repoUrl";
import type { RepoSlug } from "../utils/repoUrl";
import { coreRuntime } from "../runtime";
import { fetchBundleGzipSize } from "./bundlephobia";
import type { HttpHeaders, RequestSubject } from "./http";
import { findGithubReleaseTag, githubHeaders } from "./github";
import {
    fetchRegistryData,
    fetchWeeklyDownloads,
    maintainerNames,
    publishTime,
    repositoryUrl,
    versionDataOf,
} from "./npmRegistry";
import type { NpmVersionData } from "./npmRegistry";
import { fetchVulnerabilityCount } from "./osv";
import {
    EMPTY_COMMIT_ACTIVITY,
    EMPTY_ISSUE_COUNTS,
    fetchRepoCommitActivity,
    fetchRepoIssueCounts,
    fetchRepoStars,
} from "./repoMetadata";
import { defineLookup, StoredCountSchema, trackedLookup, withFallback } from "./trackedLookup";
import type { LookupDefinition, OptionalLookup, Requester } from "./trackedLookup";

/** Shape checks of repo values read back from the offline store (see memoizeLookup). */
const StoredCommitActivitySchema = z.object({
    lastCommitDate: z.string().nullable(),
    commitsLastYear: StoredCountSchema,
});

const StoredIssueCountsSchema = z.object({
    openPRs: StoredCountSchema,
    closedPRs: StoredCountSchema,
    openIssues: StoredCountSchema,
    closedIssues: StoredCountSchema,
});

type FetchPackageOptions = {
    /**
     * Column keys currently visible in the UI. Network calls backing only
     * hidden columns are skipped. Omit to fetch everything.
     */
    visibleColumns?: ReadonlySet<string>;

    /** Name of the package.json whose dependencies these are; tags their requests. */
    rootPackage?: string | null;
};

/** One repo lookup's target: the repo, the GitHub headers to send, and who asks. */
type RepoRequest = {
    slug: RepoSlug;
    headers: HttpHeaders;
    requester: Requester;
};

/** Live fetch of one repo value. */
type RepoFetcher<T> = (slug: RepoSlug, headers: HttpHeaders, subject: RequestSubject) => Promise<T>;

type FetchPackagesOptions = FetchPackageOptions & {
    /** Maximum number of packages fetched in parallel. */
    concurrency?: number;

    /** Once true, no further package starts; the caller drops the result. */
    isCancelled?: () => boolean;
};

/** Columns derived from the npm registry document, directly or via its repo slug. */
const COLUMNS_FROM_REGISTRY = [
    "versionDate",
    "latestVersion",
    "latestReleaseDate",
    "latestUpdateDate",
    "dependencies",
    "license",
    "deprecated",
    "isOutdated",
    "healthScore",
    "maintainers",
    "sourceCode",
    "sourceCodeTree",
    "gitStars",
    "lastCommitDate",
    "openPRs",
    "closedPRs",
    "openIssues",
    "closedIssues",
];

/** Columns backed by the PR/issue-count search against the repo host. */
const COLUMNS_FROM_ISSUE_SEARCH = ["openPRs", "closedPRs", "openIssues", "closedIssues"];
const COLUMNS_FROM_REPO_STARS = ["gitStars"];
const COLUMNS_FROM_REPO_COMMITS = ["lastCommitDate"];
const COLUMNS_FROM_SOURCE_TREE = ["sourceCodeTree"];

const LOOKUP_REPO_STARS = defineLookup("repoStars", StoredCountSchema);
const LOOKUP_REPO_COMMITS = defineLookup("repoCommits", StoredCommitActivitySchema);
const LOOKUP_REPO_ISSUE_COUNTS = defineLookup("repoIssueCounts", StoredIssueCountsSchema);
const LOOKUP_GITHUB_RELEASE_TAG = defineLookup("githubReleaseTag", z.string().nullable());

/** Error message per column backed by a failed lookup; null when none failed. */
function failedColumns(lookups: [OptionalLookup<unknown>, string[]][]): FailedLookups | null {
    const failed = lookups.flatMap(([{ error }, columns]) =>
        error == null ? [] : columns.map((column) => [column, error]),
    );
    return failed.length > 0 ? Object.fromEntries(failed) : null;
}

/**
 * Fetches enriched metadata for one npm package, skipping network calls
 * that back only hidden columns and reusing cached sub-fetches.
 *
 * @param version - The declared version or range (e.g. "^4.17.21")
 */
export async function fetchPackageInfo(
    name: string,
    version: string,
    options: FetchPackageOptions = {},
): Promise<PackageInfo> {
    const { visibleColumns, rootPackage = null } = options;
    const { registryName, range } = resolveRegistrySpec(name, version);
    const requester = { dependency: name, rootPackage };
    const isVisible = (key: string) => visibleColumns?.has(key) ?? true;
    const noData = fresh(null);
    const [registry, weeklyDownloads, vulnerabilityCount, bundleSizeGzip] = await Promise.all([
        COLUMNS_FROM_REGISTRY.some(isVisible)
            ? fetchRegistryData(registryName, requester, COLUMNS_FROM_REGISTRY.filter(isVisible))
            : noData,
        isVisible("weeklyDownloads")
            ? withFallback(() => fetchWeeklyDownloads(registryName, requester), null)
            : noData,
        isVisible("vulnerabilityCount")
            ? withFallback(() => fetchVulnerabilityCount(registryName, requester), null)
            : noData,
        isVisible("bundleSizeGzip")
            ? withFallback(() => fetchBundleGzipSize(registryName, range, requester), null)
            : noData,
    ]);
    const npmData = registry.value;
    const times = npmData?.time ?? {};
    const latestVersion = npmData?.["dist-tags"]?.latest ?? null;
    const versionData = versionDataOf(npmData, range);
    const slug = parseRepoSlug(repositoryUrl(npmData) ?? "");

    // Read after the registry answer: a token purged or saved meanwhile must apply to repo lookups.
    const headers = githubHeaders();
    const repo = slug && { slug, headers, requester };
    const lookupRepo = <T>(
        lookup: LookupDefinition<T>,
        columns: readonly string[],
        fetchLive: RepoFetcher<T>,
        fallback: T,
    ) =>
        repo && columns.some(isVisible)
            ? withFallback(() => trackedRepoLookup(lookup, columns, fetchLive, repo), fallback)
            : fresh(fallback);
    const [gitStars, commitActivity, issueCounts, sourceTree] = await Promise.all([
        lookupRepo(LOOKUP_REPO_STARS, COLUMNS_FROM_REPO_STARS, fetchRepoStars, null),
        lookupRepo(
            LOOKUP_REPO_COMMITS,
            COLUMNS_FROM_REPO_COMMITS,
            fetchRepoCommitActivity,
            EMPTY_COMMIT_ACTIVITY,
        ),
        lookupRepo(
            LOOKUP_REPO_ISSUE_COUNTS,
            COLUMNS_FROM_ISSUE_SEARCH,
            fetchRepoIssueCounts,
            EMPTY_ISSUE_COUNTS,
        ),
        COLUMNS_FROM_SOURCE_TREE.some(isVisible)
            ? withFallback(
                  () => resolveSourceTree(versionData, slug, range, headers, requester),
                  null,
              )
            : noData,
    ]);
    const sourceCode =
        slug != null
            ? repoWebUrl(slug)
            : (normaliseRepoUrl(repositoryUrl(npmData)) ?? npmData?.homepage);
    const latestReleaseDate = publishTime(times, latestVersion);
    const isOutdated = isVersionOutdated(range, latestVersion);
    const deprecated = versionData.deprecated ?? null;
    const maintainers = maintainerNames(npmData);
    const health = computeHealthScore(
        {
            latestReleaseDate,

            // Without a registry document the deprecation state is unknown, not "not deprecated".
            deprecated: npmData ? deprecated : undefined,
            isOutdated,
            maintainers,
            openIssues: issueCounts.value.openIssues,
            closedIssues: issueCounts.value.closedIssues,
            vulnerabilityCount: vulnerabilityCount.value,
        },
        new Date(),
    );
    return {
        name,
        version,
        versionDate: publishTime(times, range) ?? publishTime(times, pinnedVersionOf(range)),
        latestVersion,
        latestReleaseDate,
        latestUpdateDate: publishTime(times, "modified"),
        weeklyDownloads: weeklyDownloads.value,
        sourceCode: isHttpUrl(sourceCode) ? sourceCode : null,
        gitStars: gitStars.value,
        ...commitActivity.value,
        ...issueCounts.value,
        dependencies: versionData.dependencies ? Object.keys(versionData.dependencies) : null,
        license: extractLicense(versionData.license) ?? extractLicense(npmData?.license),
        isOutdated,
        healthScore: health?.score ?? null,
        healthSignals: health?.signals ?? null,
        deprecated,
        vulnerabilityCount: vulnerabilityCount.value,
        bundleSizeGzip: bundleSizeGzip.value,
        maintainers,
        sourceTree: sourceTree.value,
        staleSince: oldestStaleSince([
            registry,
            weeklyDownloads,
            vulnerabilityCount,
            bundleSizeGzip,
            gitStars,
            commitActivity,
            issueCounts,
            sourceTree,
        ]),
        failedLookups: failedColumns([
            [weeklyDownloads, ["weeklyDownloads"]],
            [vulnerabilityCount, ["vulnerabilityCount"]],
            [bundleSizeGzip, ["bundleSizeGzip"]],
            [gitStars, COLUMNS_FROM_REPO_STARS],
            [commitActivity, COLUMNS_FROM_REPO_COMMITS],
            [issueCounts, COLUMNS_FROM_ISSUE_SEARCH],
            [sourceTree, COLUMNS_FROM_SOURCE_TREE],
        ]),
    };
}

/**
 * Fetches enriched metadata for multiple packages, at most `concurrency`
 * at a time. A failing package yields a PackageError instead of rejecting.
 * Null once `isCancelled` stopped a package from starting: rows would be missing.
 */
export async function fetchPackagesInfo(
    packages: PackageInput[],
    options: FetchPackagesOptions = {},
): Promise<DependencyRow[] | null> {
    const {
        concurrency = coreRuntime().settings().fetchConcurrency,
        isCancelled = () => false,
        ...fetchOptions
    } = options;
    const results = Array.from<DependencyRow>({ length: packages.length });
    let nextIndex = 0;
    let wasCancelled = false;

    async function worker(): Promise<void> {
        while (nextIndex < packages.length) {
            wasCancelled ||= isCancelled();
            if (wasCancelled) {
                return;
            }
            const i = nextIndex++;
            const { name, version } = packages[i];
            const result = await settle(() => fetchPackageInfo(name, version, fetchOptions));
            results[i] = result.ok ? result.value : { name, version, error: result.error.message };
        }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, packages.length) }, worker));
    return wasCancelled ? null : results;
}

/** Memoized `lookup` of one repo, keyed by its slug, tagged with `columns` (see trackedLookup). */
function trackedRepoLookup<T>(
    lookup: LookupDefinition<T>,
    columns: readonly string[],
    fetchLive: RepoFetcher<T>,
    { slug, headers, requester }: RepoRequest,
): Promise<Lookup<T>> {
    return trackedLookup(lookup, repoSlugKey(slug), requester, columns, (subject) =>
        fetchLive(slug, headers, subject),
    );
}

/**
 * How this version's source can be browsed: npm's tarball when listed
 * (nearly always), else a matching GitHub release tag. Other hosts get no
 * fallback; their tree/tag APIs differ and npm rarely lacks a tarball.
 */
async function resolveSourceTree(
    versionData: NpmVersionData,
    slug: RepoSlug | null,
    range: string,
    headers: HttpHeaders,
    requester: Requester,
): Promise<Lookup<SourceTreeRef | null>> {
    // Registry data picks the URL; only http(s) may be fetched, never data: or blob:.
    const tarballUrl = versionData.dist?.tarball;
    if (isHttpUrl(tarballUrl)) {
        return fresh({ provider: "npm", tarballUrl });
    }
    const pinnedVersion = pinnedVersionOf(range);
    if (slug?.host !== GITHUB_HOST || !pinnedVersion) {
        return fresh(null);
    }
    const key = `${repoSlugKey(slug)}@${pinnedVersion}`;
    const { value: tag, staleSince } = await trackedLookup(
        LOOKUP_GITHUB_RELEASE_TAG,
        key,
        requester,
        COLUMNS_FROM_SOURCE_TREE,
        (subject) => findGithubReleaseTag(slug.owner, slug.repo, pinnedVersion, headers, subject),
    );
    if (!tag) {
        return { value: null, staleSince };
    }
    return { value: { provider: "github", owner: slug.owner, repo: slug.repo, tag }, staleSince };
}
