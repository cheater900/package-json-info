type SemverTuple = [number, number, number];

/** Lookbehind anchors the match at a digit run's start; without it a long digit run costs O(n²). */
const LEADING_SEMVER = /(?<!\d)(\d+)\.(\d+)\.(\d+)/;

/** Extracts the leading `major.minor.patch` from a version or range string. */
export function parseLeadingSemver(raw: string): SemverTuple | null {
    const match = raw.match(LEADING_SEMVER);
    if (!match) {
        return null;
    }
    return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** Leading `major.minor.patch` of a range ("^1.2.3" -> "1.2.3"), or undefined. */
export function pinnedVersionOf(range: string): string | undefined {
    return parseLeadingSemver(range)?.join(".");
}

/** Leading semver of `declared` and of `latest`; null when either is missing or has none. */
function parseVersionPair(
    declared: string | null | undefined,
    latest: string | null | undefined,
): [SemverTuple, SemverTuple] | null {
    const declaredSemver = declared ? parseLeadingSemver(declared) : null;
    const latestSemver = latest ? parseLeadingSemver(latest) : null;
    return declaredSemver && latestSemver ? [declaredSemver, latestSemver] : null;
}

/** Compares two parsed semver tuples: negative if `a` < `b`, positive if `a` > `b`, 0 if equal. */
export function compareSemver(a: SemverTuple, b: SemverTuple): number {
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) {
            return a[i] - b[i];
        }
    }
    return 0;
}

/**
 * Best-effort check for whether a declared version or semver range (e.g.
 * "^3.5.34") is behind the latest published version. This is a lightweight
 * numeric comparison of the leading major.minor.patch in each string, not a
 * full semver-range satisfaction check, so it can be wrong for exotic
 * ranges (e.g. "workspace:*") — but is right for the common case of a
 * single pinned or caret/tilde-prefixed version.
 *
 * @returns true if outdated, false if not, or null if either version
 *          couldn't be parsed as a leading semver.
 */
export function isVersionOutdated(
    declared: string | null | undefined,
    latest: string | null | undefined,
): boolean | null {
    const versions = parseVersionPair(declared, latest);
    return versions ? compareSemver(...versions) < 0 : null;
}

/**
 * How many major versions a declared range trails the latest version.
 *
 * @returns 0 when level or ahead, or null when either side has no leading semver.
 */
export function majorVersionsBehind(range: string, latest: string | null): number | null {
    const versions = parseVersionPair(range, latest);
    if (!versions) {
        return null;
    }
    const [[declaredMajor], [latestMajor]] = versions;
    return Math.max(0, latestMajor - declaredMajor);
}
