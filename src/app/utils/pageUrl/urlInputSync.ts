import { INPUT_URL_QUERY_PARAM } from "../../constants";

/**
 * Reads the `inputUrl` query param from a `location.search` string (e.g.
 * "?inputUrl=https%3A%2F%2Fexample.com"). Returns an empty string if it's
 * absent, same as an empty text input.
 */
export function readInputUrlParam(search: string): string {
    return new URLSearchParams(search).get(INPUT_URL_QUERY_PARAM) ?? "";
}

/**
 * `href` with `inputUrl` set to `value`, or removed when `value` is empty,
 * other params kept, as an absolute URL for `history.replaceState`. A
 * relative "path?query" would not do: under a path starting with "//" it
 * names another host, and replaceState throws.
 */
export function hrefWithInputUrlParam(href: string, value: string): string {
    const url = new URL(href);
    if (!value) {
        url.searchParams.delete(INPUT_URL_QUERY_PARAM);
        return url.href;
    }
    url.searchParams.set(INPUT_URL_QUERY_PARAM, value);
    return url.href;
}
