import { z } from "zod";
import { OSV_MAX_PAGES, OSV_NPM_ECOSYSTEM, OSV_QUERY_URL } from "../constants";
import { lenient } from "../utils/lenient";
import type { Lookup } from "../utils/async/memoizeLookup";
import { fetchJson } from "./http";
import { defineLookup, StoredCountSchema, trackedLookup } from "./trackedLookup";
import type { Requester } from "./trackedLookup";

const OsvQuerySchema = z
    .object({
        vulns: lenient(z.array(z.unknown())),
        next_page_token: lenient(z.string()),
    })
    .catch({});

const LOOKUP_VULNERABILITY_COUNT = defineLookup("vulnerabilityCount", StoredCountSchema);

/**
 * Known security advisories via OSV, following `next_page_token` across
 * result pages. Throws on failure; OSV may block browser requests (CORS,
 * rate limits).
 */
export function fetchVulnerabilityCount(
    name: string,
    requester: Requester,
): Promise<Lookup<number | null>> {
    return trackedLookup(
        LOOKUP_VULNERABILITY_COUNT,
        name,
        requester,
        ["vulnerabilityCount"],
        async (subject) => {
            const seenPageTokens = new Set<string>();
            let count = 0;
            let pageToken: string | undefined;
            for (let page = 1; page <= OSV_MAX_PAGES; page++) {
                const answer = await fetchJson(
                    OSV_QUERY_URL,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            package: { name, ecosystem: OSV_NPM_ECOSYSTEM },
                            page_token: pageToken,
                        }),
                    },
                    subject,
                );
                if (answer == null) {
                    return null;
                }
                const data = OsvQuerySchema.parse(answer);
                count += data.vulns?.length ?? 0;
                pageToken = data.next_page_token;

                // A token seen before (A -> B -> A) would loop forever; treat it as the last page.
                if (!pageToken || seenPageTokens.has(pageToken)) {
                    return count;
                }
                seenPageTokens.add(pageToken);
            }

            // Still paging after OSV_MAX_PAGES: the total is unknown, not `count`.
            return null;
        },
    );
}
