import { z } from "zod";
import { BUNDLEPHOBIA_SIZE_URL } from "../constants";
import { lenient } from "../utils/lenient";
import type { Lookup } from "../utils/async/memoizeLookup";
import { pinnedVersionOf } from "../utils/package/semver";
import { fetchJson } from "./http";
import { defineLookup, StoredCountSchema, trackedLookup } from "./trackedLookup";
import type { Requester } from "./trackedLookup";

const BundlephobiaSchema = z.object({ gzip: lenient(z.number()) }).catch({});

const LOOKUP_BUNDLE_SIZE = defineLookup("bundleSize", StoredCountSchema);

/** Min+gzip size via Bundlephobia. Version-scoped, since size differs across versions. Throws on failure. */
export function fetchBundleGzipSize(
    name: string,
    range: string,
    requester: Requester,
): Promise<Lookup<number | null>> {
    const pinnedVersion = pinnedVersionOf(range);
    const packageSpec = pinnedVersion ? `${name}@${pinnedVersion}` : name;
    return trackedLookup(
        LOOKUP_BUNDLE_SIZE,
        packageSpec,
        requester,
        ["bundleSizeGzip"],
        (subject) =>
            fetchJson(
                `${BUNDLEPHOBIA_SIZE_URL}?package=${encodeURIComponent(packageSpec)}`,
                {},
                subject,
            ).then((data) => BundlephobiaSchema.parse(data).gzip ?? null),
    );
}
