import { z } from "zod";
import type { ZodType } from "zod";
import { coreRuntime } from "../runtime";
import { fresh, lookupKey, memoizeLookup } from "../utils/async/memoizeLookup";
import type { Lookup, LookupKind } from "../utils/async/memoizeLookup";
import { settle } from "../utils/async/settle";
import type { RequestSubject } from "./http";

/** Shape check of a stored count, read back from the offline store (see memoizeLookup). */
export const StoredCountSchema = z.number().nullable();

/** Who asks for a lookup: a dependency row and the package.json it belongs to. */
export type Requester = {
    dependency: string;
    rootPackage: string | null;
};

/** One lookup kind: its in-memory cache and the shape its stored value must have. */
export type LookupDefinition<T> = {
    kind: LookupKind;
    cache: Map<string, Promise<Lookup<T>>>;
    storedSchema: ZodType<T>;
};

/** An optional lookup's answer; `error` is set when it failed live with nothing stored. */
export type OptionalLookup<T> = Lookup<T> & {
    error?: string;
};

// Caches hold promises keyed by each lookup's natural key (package name,
// name@version, or repo slug), so concurrent callers share one in-flight
// request and packages sharing a name or monorepo share results. No
// whole-PackageInfo cache: which sub-fetches run depends on visible columns.
// Caches live for the page load. Failed lookups reject and are evicted
// (see memoizeAsync), so a rate limit or outage is retried on the next
// fetch instead of being cached as "no data". A failed lookup answered from
// the offline store is evicted too (see memoizeLookup).
const lookups: LookupDefinition<unknown>[] = [];

/** Request subject per lookupKey; callers sharing a request share its subject. */
const subjectsByLookup = new Map<string, RequestSubject>();

/** New lookup kind, registered so clearPackageInfoCache clears its cache. */
export function defineLookup<T>(kind: LookupKind, storedSchema: ZodType<T>): LookupDefinition<T> {
    const lookup: LookupDefinition<T> = { kind, cache: new Map(), storedSchema };
    lookups.push(lookup as LookupDefinition<unknown>);
    return lookup;
}

/** Clears every in-memory metadata cache, e.g. after the proxy changes. */
export function clearPackageInfoCache(): void {
    for (const lookup of lookups) {
        lookup.cache.clear();
    }
    subjectsByLookup.clear();
}

/**
 * Subject of lookup `kind`/`key`, with the requester's dependency and
 * `columns` added and its root package set. Called on cache hits too, so a
 * shared request lists every dependency using it.
 */
function subjectFor(
    kind: LookupKind,
    key: string,
    requester: Requester,
    columns: readonly string[],
): RequestSubject {
    const subjectKey = lookupKey(kind, key);
    let subject = subjectsByLookup.get(subjectKey);
    if (!subject) {
        subject = coreRuntime().trackSubject({
            package: null,
            dependencies: new Set<string>(),
            columns: new Set<string>(),
        });
        subjectsByLookup.set(subjectKey, subject);
    }
    subject.package = requester.rootPackage;
    subject.dependencies.add(requester.dependency);
    for (const column of columns) {
        subject.columns.add(column);
    }
    return subject;
}

/**
 * Memoized `lookup` of `key`, its request tagged with `requester` and
 * `columns` (see subjectFor).
 */
export function trackedLookup<T>(
    lookup: LookupDefinition<T>,
    key: string,
    requester: Requester,
    columns: readonly string[],
    fetchLive: (subject: RequestSubject) => Promise<T>,
): Promise<Lookup<T>> {
    const subject = subjectFor(lookup.kind, key, requester, columns);
    return memoizeLookup(lookup.cache, lookup.kind, key, lookup.storedSchema, () =>
        fetchLive(subject),
    );
}

/**
 * Optional per-field lookups fall back to `fallback` so one failing service
 * can't fail the row; the error message is kept so the cells can tell
 * "lookup failed" from "no data".
 */
export async function withFallback<T>(
    request: () => Promise<Lookup<T>>,
    fallback: T,
): Promise<OptionalLookup<T>> {
    const result = await settle(request);
    return result.ok ? result.value : { ...fresh(fallback), error: result.error.message };
}
