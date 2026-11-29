export const EXIT_OK = 0;
export const EXIT_LOAD_FAILURE = 1;
export const EXIT_BAD_ARGUMENTS = 2;

export const ENV_PROXY_URL = "PJI_PROXY_URL";
export const ENV_FETCH_TIMEOUT_MS = "PJI_FETCH_TIMEOUT_MS";
export const ENV_FETCH_CONCURRENCY = "PJI_FETCH_CONCURRENCY";
export const ENV_GITHUB_TOKEN = "GITHUB_TOKEN";
export const ENV_CACHE_HOME = "XDG_CACHE_HOME";

export const CACHE_DIR_NAME = "package-json-info";

/** Owner only: token-backed lookups may hold metadata of private repos. */
export const CACHE_DIR_MODE = 0o700;
export const CACHE_FILE_MODE = 0o600;

export const REPORT_KIND_MARKDOWN = "md";
export const REPORT_KIND_PDF = "pdf";
