# Notes

Gaps and decisions audits left open. Not planned yet; item moves to
[ROADMAP.md](ROADMAP.md) once planned. Feature ideas live in
[IDEA.md](IDEA.md). Issues staying as is go in
[KNOWN_ISSUES.md](KNOWN_ISSUES.md).

## Security

- **No CSP.** Repo has no hosting config, and `<meta>` CSP breaks Vite dev
  server. On deploy host, set `script-src 'self'; object-src 'none';
  base-uri 'none'; frame-ancestors 'none'`. `connect-src` must stay open
  (`https: http:`): URL input, tarball URLs and CORS proxy can be any URL.
  Without CSP, XSS could use decrypted GitHub token.
- **CSV skips full-width formula starts** (`＝＋－＠`). Unclear whether
  Excel runs them as formulas in CSV import; prefix would be defense in
  depth only.
- **Deep JSON nesting in share link** (about 200k `[`) likely overflows
  stack in vue-json-pretty, since its clone and flatten recurse and viewer
  opens by default. Not checked in browser. Nesting cap would reject valid
  JSON.

## Reliability

- **Workspace pattern `packages/**` also lists `packages` itself** when
  `packages/package.json` exists: trailing `**` matches zero folders. npm
  and pnpm likely do same; not checked against their source.

## Behavior to know

- **CLI output marks no stale rows.** Offline, CLI tables show stored
  values like live ones; export documents carry no stale note.
  Report data coverage still counts rows using stored values.
- **`--output -` writes file named `-`**, not stdout. Use
  `--output /dev/stdout`.
- **Health column starts hidden for existing users.** Saved column
  preferences lack new key, so column is hidden and last in order. New
  users see it after Outdated.
- **Health score varies with visible columns.** Issue ratio and
  vulnerabilities count only while their columns show.
- **Reload replays share link.** Page reload refetches `?step=` chain
  instead of returning to built-in view.
- **Share link fetches on open.** `step=url:` link fetches that URL without
  click. Capped at 20 steps of 2,000 characters, http(s) only.
  No cap on dependency count: crafted package.json with thousands of
  dependencies fetches every row, using GitHub token for stars and 4
  issue searches per repo, so it burns token rate limit. Options: cap
  rows per table, or ask before share-link replay above N dependencies.
- **Fallback store never evicts.** Keeps whole registry documents, several
  MB for popular packages. With GitHub token, star and issue counts of
  private repos stay stored unencrypted until token purge. Token itself
  never gets stored.
- **Not in share link**: pasted and uploaded files, sort, search and
  column state.
- **Report fetches hidden columns.** Generate report loads every column
  filter sections read, as export does for picked columns. Health score in
  report can differ from table: issue ratio and vulnerabilities count
  there even while their columns stay hidden.
- **Report wording stays factual.** No advice words, no judgment beyond
  preset labels. Unit test enforces word list; new report text keeps it.

## Display

- **Light theme contrast**: vue-json-pretty string values keep library's
  bright green. Name-cell cursor SVG (data URL, so no CSS variable) stays
  green.
- **Light theme may flash dark** for one frame on load: CSS paints before
  `main.js` sets `data-color-scheme`. Fix: inline script in `index.html`
  reading stored settings.

## Code

- **`DependencyCell.vue`**: column key `sourceCodeTree` does not match
  field name `sourceTree`. Rename needs migration: key persists in saved
  column visibility and order, and doubles as i18n key.
- **`fetchRepoStars` guards unknown host** although `parseRepoSlug`
  yields only `SUPPORTED_REPO_HOSTS`. Kept: covers host added to that list
  before it gets stars fetcher.
- **Report replaces open modal**: modal opened while report loads (for
  example network log) gets replaced when report finishes.
- **Markdown heading ending in ` #`** loses that `#`: GFM reads it as
  closing sequence. Report headings come from i18n text, so no current
  heading hits it.

- **Column keys typed `string`**: a `ColumnKey` union would catch typos
  in column lists, filters and stored preferences, but touches most of
  core and app. Left for own change.
- **`rootPackage: pkg.name ?? null`** repeats in 3 history fetches and
  CLI run. Kept: one short expression per call site, no shared caller.
- **`LookupKind` lives in `memoizeLookup.ts`**, not `src/core/types.ts`:
  only lookup store code uses it.
- **Health filter thresholds** stay literal numbers inside preset data:
  each preset is its own named row, so constants would only rename them.
- **Registry host literals in tests** (`registry.npmjs.org` and others,
  about 100 uses): URLs stay readable where each test stubs them.

## Verification

- **Untested on purpose**: `isStillCached` check in `memoizeLookup` and
  cancel latch in `fetchEntryDependencies`. Breaking first costs at most
  one extra fetch after cache clear mid-lookup. Second guards state no
  navigation reaches, since revisit always replaces fetch token.
- **Manual check with real fine-grained PAT** not done yet: save, Verify
  shows 5000, reload keeps it, Purge clears it. Also set proxy, check
  user-URL fetch goes through it while `api.github.com` calls do not.
- **E2e `network badge shows failure`** (`tests/e2e/settings.spec.ts`)
  failed twice in full runs with failure count 0, then passed alone and
  in later full runs. Cold Vite dev server suspected, not proven.
