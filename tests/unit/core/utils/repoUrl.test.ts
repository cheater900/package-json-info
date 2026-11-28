import { describe, it, expect } from "vitest";
import { isRepoHostUrl, parseRepoSlug, normaliseRepoUrl } from "../../../../src/core/utils/repoUrl";

describe("parseRepoSlug", () => {
    it.each(["git+https://github.com/owner/repo.git#main", "https://github.com/owner/repo.git/"])(
        "drops .git suffix followed by ref or slash in %s",
        (raw) => {
            expect(parseRepoSlug(raw)?.repo).toBe("repo");
        },
    );

    it("parses plain https GitHub URL", () => {
        expect(parseRepoSlug("https://github.com/owner/repo")).toEqual({
            host: "github.com",
            owner: "owner",
            repo: "repo",
        });
    });

    it("parses git+https URL with .git suffix", () => {
        expect(parseRepoSlug("git+https://github.com/owner/repo.git")).toEqual({
            host: "github.com",
            owner: "owner",
            repo: "repo",
        });
    });

    it("parses git:// URL", () => {
        expect(parseRepoSlug("git://github.com/owner/repo.git")).toEqual({
            host: "github.com",
            owner: "owner",
            repo: "repo",
        });
    });

    it("parses ssh://git@ URL", () => {
        expect(parseRepoSlug("ssh://git@github.com/owner/repo.git")).toEqual({
            host: "github.com",
            owner: "owner",
            repo: "repo",
        });
    });

    it("parses scp-like git@host:owner/repo URL", () => {
        expect(parseRepoSlug("git@github.com:owner/repo.git")).toEqual({
            host: "github.com",
            owner: "owner",
            repo: "repo",
        });
    });

    it("parses github: shorthand", () => {
        expect(parseRepoSlug("github:owner/repo")).toEqual({
            host: "github.com",
            owner: "owner",
            repo: "repo",
        });
    });

    it("parses GitLab and Codeberg URLs", () => {
        expect(parseRepoSlug("https://gitlab.com/owner/repo")).toEqual({
            host: "gitlab.com",
            owner: "owner",
            repo: "repo",
        });
        expect(parseRepoSlug("https://codeberg.org/owner/repo")).toEqual({
            host: "codeberg.org",
            owner: "owner",
            repo: "repo",
        });
    });

    it.each([
        ["git+https://gitlab.com/group/sub/project.git", "group/sub", "project"],
        ["git@gitlab.com:group/sub/deeper/project.git", "group/sub/deeper", "project"],
        ["https://gitlab.com/group/sub/project/", "group/sub", "project"],
        ["https://gitlab.com/group/sub/project/-/tree/main/pkg", "group/sub", "project"],
        ["https://gitlab.com/group/project/-/blob/main/package.json", "group", "project"],
        ["https://gitlab.com/group/project.git#main", "group", "project"],
        ["https://gitlab.com/group/sub/project/blob/main/package.json", "group/sub", "project"],
        ["https://gitlab.com/group/tree/project", "group/tree", "project"],
    ])("parses GitLab subgroup path %s", (raw, owner, repo) => {
        expect(parseRepoSlug(raw)).toEqual({ host: "gitlab.com", owner, repo });
    });

    it("keeps GitHub owner + repo as first two segments", () => {
        expect(parseRepoSlug("https://github.com/owner/repo/tree/main/pkg")).toEqual({
            host: "github.com",
            owner: "owner",
            repo: "repo",
        });
    });

    it.each([
        "https://gitlab.com/group/../project",
        "https://gitlab.com/group/sub/..",
        "https://github.com/../..",
        "https://github.com/owner/..",
        "github:owner/repo&per_page=100",
        "https://github.com/own er/repo",
        "https://github.com/owner?x=1/repo",
    ])("rejects unsafe owner or repo in %s", (raw) => {
        expect(parseRepoSlug(raw)).toBeNull();
    });

    it("returns null for empty string or unsupported host", () => {
        expect(parseRepoSlug("")).toBeNull();
        expect(parseRepoSlug("https://bitbucket.org/owner/repo")).toBeNull();
    });

    it("rejects long URL repeating GitLab host in linear time", () => {
        const start = performance.now();

        expect(parseRepoSlug(`${"gitlab.com/".repeat(100_000)}!`)).toBeNull();
        expect(performance.now() - start).toBeLessThan(1000);
    });
});

describe("normaliseRepoUrl", () => {
    it("returns null for missing URL", () => {
        expect(normaliseRepoUrl(undefined)).toBeNull();
        expect(normaliseRepoUrl("")).toBeNull();
    });

    it("strips git+ prefix and .git suffix", () => {
        expect(normaliseRepoUrl("git+https://example.com/owner/repo.git")).toBe(
            "https://example.com/owner/repo",
        );
    });

    it("rewrites git:// and ssh://git@ to https://", () => {
        expect(normaliseRepoUrl("git://example.com/owner/repo")).toBe(
            "https://example.com/owner/repo",
        );
        expect(normaliseRepoUrl("ssh://git@example.com/owner/repo")).toBe(
            "https://example.com/owner/repo",
        );
    });

    it("leaves https URL untouched", () => {
        expect(normaliseRepoUrl("https://example.com/owner/repo")).toBe(
            "https://example.com/owner/repo",
        );
    });
});

describe("parseRepoSlug host matching", () => {
    it("ignores lookalike host containing supported host name", () => {
        expect(parseRepoSlug("https://notgithub.com/owner/repo")).toBeNull();
    });

    it("accepts www subdomain", () => {
        expect(parseRepoSlug("https://www.github.com/owner/repo")).toEqual({
            host: "github.com",
            owner: "owner",
            repo: "repo",
        });
    });
});

describe("isRepoHostUrl", () => {
    it("returns true for URL on supported repo host", () => {
        expect(isRepoHostUrl("https://github.com/owner/repo")).toBe(true);
        expect(isRepoHostUrl("https://gitlab.com/owner/repo")).toBe(true);
        expect(isRepoHostUrl("https://codeberg.org/owner/repo")).toBe(true);
    });

    it("returns false for URL on other host", () => {
        expect(isRepoHostUrl("https://example.com/package.json")).toBe(false);
        expect(
            isRepoHostUrl("https://raw.githubusercontent.com/owner/repo/main/package.json"),
        ).toBe(false);
    });

    it("returns false for unparseable URL, no throw", () => {
        expect(isRepoHostUrl("not a url")).toBe(false);
        expect(isRepoHostUrl("")).toBe(false);
    });
});
