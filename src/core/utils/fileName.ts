/**
 * Dashes join the unsafe runs, so one dash remains per edge. `-+$` on long
 * dash runs backtracks in quadratic time and freezes the tab on a hostile name.
 */
const FILE_NAME_UNSAFE_RUNS = /[^a-z0-9]+/g;
const FILE_NAME_EDGE_DASHES = /^-|-$/g;

/** Slug length cap: slug, suffix and extension stay under the 255-byte file name limit. */
const FILE_NAME_SLUG_MAX_LENGTH = 200;

/** File name without extension: `title` slug, then `suffix`, e.g. ("@vue/test-utils", "report") -> "vue-test-utils-report". */
export function slugFileBaseName(title: string, suffix: string): string {
    const slug = title
        .toLowerCase()
        .replace(FILE_NAME_UNSAFE_RUNS, "-")
        .slice(0, FILE_NAME_SLUG_MAX_LENGTH)
        .replace(FILE_NAME_EDGE_DASHES, "");
    return slug ? `${slug}-${suffix}` : suffix;
}
