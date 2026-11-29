/** How to fetch a package version's browsable source: npm tarball or GitHub release tag. */
export type SourceTreeRef =
    | { provider: "npm"; tarballUrl: string }
    | { provider: "github"; owner: string; repo: string; tag: string };

export type PackageInput = {
    name: string;
    version: string;
};

export type FailedLookups = Record<string, string>;

export type PackageInfo = {
    name: string;
    version: string;
    versionDate: string | null;
    latestVersion: string | null;
    latestReleaseDate: string | null;
    latestUpdateDate: string | null;
    weeklyDownloads: number | null;
    sourceCode: string | null;
    gitStars: number | null;

    /** ISO time of the newest default-branch commit within the commit window; null when unknown or none in window. */
    lastCommitDate: string | null;

    /** Commits within the commit window, capped at the sample size; null when unknown. */
    commitsLastYear: number | null;
    openPRs: number | null;
    closedPRs: number | null;
    openIssues: number | null;
    closedIssues: number | null;
    dependencies: string[] | null;
    license: string | null;
    isOutdated: boolean | null;

    /** 0-100, higher = healthier; null when no signal was available. */
    healthScore: number | null;

    /** Keys of the signals healthScore was computed from. */
    healthSignals: string[] | null;
    deprecated: string | null;
    vulnerabilityCount: number | null;
    bundleSizeGzip: number | null;
    maintainers: string[] | null;

    /** How to fetch this version's browsable source tree, or null if neither npm nor a supported host has one available. */
    sourceTree: SourceTreeRef | null;

    /** ISO time of the oldest stored value used after a failed live lookup; null when every lookup was live. */
    staleSince: string | null;

    /** Column key -> error message, per column whose live lookup failed with no stored value; null when none failed. */
    failedLookups: FailedLookups | null;
};

export type SortDirection = "asc" | "desc";

export type PackageError = {
    name: string;
    version: string;
    error: string;
};

/** One table row: fetched metadata, or the error that stopped the fetch. */
export type DependencyRow = PackageInfo | PackageError;

export function isPackageError(row: DependencyRow): row is PackageError {
    return "error" in row;
}

/** Which package.json dependency list a table shows. */
export type DependencyListId = "deps" | "devDeps";

/** One dependency table: its list, heading and rows. */
export type DependencyTable = {
    id: DependencyListId;
    title: string;
    dependencies: DependencyRow[];
};
