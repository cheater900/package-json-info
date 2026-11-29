import { GITHUB_HOST, GITLAB_HOST, MAX_REPO_URL_LENGTH, SUPPORTED_REPO_HOSTS } from "../constants";

/**
 * A parsed `{ host, owner, repo }` reference to a source code repository.
 * A GitLab owner may hold subgroups (`group/sub`).
 */
export type RepoSlug = {
    host: string;
    owner: string;
    repo: string;
};

/** One owner or repo name: only the characters the hosts allow in names. */
const NAME_PATTERN = "[\\w.-]+";

/**
 * Path segments GitLab reserves, so no project bears them: one after a
 * candidate repo ends the project path. `-` starts current routes
 * (`/-/blob/...`); the rest are legacy routes (`/blob/...`) and the like.
 */
const GITLAB_RESERVED_SEGMENTS = [
    "-",
    "badges",
    "blame",
    "blob",
    "builds",
    "commits",
    "create",
    "create_dir",
    "edit",
    "files",
    "find_file",
    "new",
    "preview",
    "raw",
    "refs",
    "tree",
    "update",
    "wikis",
];

/**
 * GitLab nests projects in subgroups (`group/sub/project`), so its owner
 * may span several segments. The shortest owner whose repo ends the path,
 * or precedes a reserved segment, wins.
 */
const GITLAB_SLUG_PATTERN = `(${NAME_PATTERN}(?:/${NAME_PATTERN})*?)/(${NAME_PATTERN}?)(?:\\.git)?(?=/(?:${GITLAB_RESERVED_SEGMENTS.join("|")})(?:/|$)|/?(?:[?#\\s]|$))`;

/** GitHub and Codeberg: owner and repo are the first two segments; anything may follow. */
const FLAT_SLUG_PATTERN = `(${NAME_PATTERN})/(${NAME_PATTERN}?)(?:\\.git)?(?=[/?#\\s]|$)`;

const HOST_SLUG_PATTERNS = SUPPORTED_REPO_HOSTS.map((host) => ({
    host,

    // Host must start the string or follow "/", "@" or "." so "notgithub.com" never matches.
    // The name limits keep registry data from injecting query params or "../"
    // into API URLs built from owner and repo.
    // A ".git" suffix is dropped even when a "#ref" or path follows it.
    pattern: new RegExp(
        `(?:^|[/@.])${host.replace(/\./g, "\\.")}/${host === GITLAB_HOST ? GITLAB_SLUG_PATTERN : FLAT_SLUG_PATTERN}`,
        "i",
    ),
}));

/** "." or "..": resolves to a parent path instead of naming an owner or repo. */
const DOT_SEGMENT = /^\.{1,2}$/;

/** Rewrites git+https://, git:// and ssh://git@ repository URLs to plain https, dropping `.git`. */
export function normaliseRepoUrl(raw: string | undefined): string | null {
    if (!raw) {
        return null;
    }
    return raw
        .replace(/^git\+/, "")
        .replace(/^git:\/\//, "https://")
        .replace(/^ssh:\/\/git@/, "https://")
        .replace(/\.git$/, "");
}

/**
 * Parses a slug for any SUPPORTED_REPO_HOSTS out of a git URL or shorthand:
 * git+https://, git://, ssh://git@, git@host:owner/repo, github:owner/repo.
 */
export function parseRepoSlug(raw: string): RepoSlug | null {
    if (raw.length > MAX_REPO_URL_LENGTH) {
        return null;
    }
    const normalised = normaliseRepoUrl(raw)
        ?.replace(/^git@([^:]+):/, "https://$1/")
        .replace(/^github:/, `https://${GITHUB_HOST}/`);
    if (!normalised) {
        return null;
    }
    for (const { host, pattern } of HOST_SLUG_PATTERNS) {
        const match = normalised.match(pattern);
        const segments = match ? [...match[1].split("/"), match[2]] : [];
        if (match && !segments.some((segment) => DOT_SEGMENT.test(segment))) {
            return { host, owner: match[1], repo: match[2] };
        }
    }
    return null;
}

/**
 * True if `url`'s host is one of SUPPORTED_REPO_HOSTS. An unparseable URL
 * counts as "not a repo URL"; whichever fetch runs next reports the error.
 */
export function isRepoHostUrl(url: string): boolean {
    if (!URL.canParse(url)) {
        return false;
    }
    return SUPPORTED_REPO_HOSTS.includes(new URL(url).hostname);
}

export function repoWebUrl(slug: RepoSlug): string {
    return `https://${slug.host}/${slug.owner}/${slug.repo}`;
}

export function repoSlugKey(slug: RepoSlug): string {
    return `${slug.host}/${slug.owner}/${slug.repo}`;
}
