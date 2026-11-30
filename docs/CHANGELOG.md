# Changelog

Condensed from git history. Newest month first.

## 2026-11

### Features

#### CLI

- **Offline cache**: last good lookups go to
  `$XDG_CACHE_HOME/package-json-info` (else `~/.cache/package-json-info`),
  one file per lookup. Failed fetch serves stored value, as web app does
  with IndexedDB. **`--no-cache`** skips it.
- **Settings flags** `--proxy-url`, `--timeout`, `--concurrency`, with env
  fallbacks `PJI_PROXY_URL`, `PJI_FETCH_TIMEOUT_MS`,
  `PJI_FETCH_CONCURRENCY`. **GitHub token** from `GITHUB_TOKEN` only.
  Invalid number warns and uses default; proxy URL with credentials exits 2.
- **`--format <csv|xlsx|markdown|html|pdf>`** writes export file,
  **`--report md`** prints dependency report, **`--report pdf`** writes
  it. `--output` names file, else `<package>-dependencies.<ext>` or
  `<package>-report.pdf` in current dir; written path goes to stderr.
- **`package-json-info <source>`** prints Markdown dependency tables
  (Deps, Dev Deps unless `--no-dev`) to stdout. Source: file path (BOM
  dropped), directory (its `package.json`), http(s) URL (repo URLs
  resolve to their package.json) or npm spec. Piping into `head` exits
  clean. Exit code 1
  on load or parse failure, 2 on bad arguments. **`npm run build:cli`**
  bundles `src/cli/main.ts` with Vite SSR into `dist-cli/main.js`, wired
  as `bin`.

#### Report

- **Dependency report**: **Generate report** button below both tables
  shows "Loading..." while it fetches columns filter sections read, then
  opens **report modal** with **Export Markdown** and **Export PDF**
  buttons. Report covers rows tables show (search + filters): overview,
  data coverage, data sources, then one section per **filter section**
  with definition, preset counts per table and matching packages with
  their values. Facts only, no advice; a test guards wording. Builder and
  renderers live in `src/core/report` for future CLI.

#### Filters

- **Filters panel** filters both tables by **health presets**: last
  published, last updated, installed version age, commit
  activity, open PR and issue ratios, vulnerabilities, bundle size, health
  score, status, maintainers, adoption, license, source. One preset per
  section, sections combined. Picking preset shows its hidden columns and
  fetches their data; filter waits for it. Hiding column clears its
  filters. Session only; export stays unfiltered. **Filters** button
  beside search box opens and closes panel. Panel sits in page between
  search row and tables; its section boxes widen with screen. Opening it
  while scrolled past scrolls panel back under sticky search row.

#### Network

- **Network badge** at bottom right: segmented bar plus success, failure
  and pending counts for current request batch. Shows when batch starts,
  hides 3 s after it settles without failures. Failures keep it until
  dismissed. Click opens network logs.
- **Network log**: **View network logs** in settings menu opens modal
  listing every request, newest first. Columns: state icon, time, method,
  URL, **package** (loaded package.json request served),
  **dependencies**, columns, status, size. Summary counts failed, pending
  and successful requests. **Retry** button on failed row refetches
  matching failed table rows, or resends request. Body breaking off
  mid-download marks request failed. Log stays in memory, capped at 1000
  requests. Replays never keep GitHub token. **Size** counts only body
  bytes app reads, so download size limits still stop transfer. Long
  **URL** (after 80 characters), package, dependency and column text clips
  with ellipsis. Click expands and collapses it, as in dependency tables.

#### Export

- **Table export** as **CSV**, **XLSX**, **Markdown**, **HTML** and
  **PDF**: **Export** button opens **export form** to pick tables, columns
  and format. Export takes every row of each picked table; search filter
  does not apply. Picking column tables never loaded fetches it with
  spinner, holding Download until it arrives, without touching tables.
  XLSX uses `write-excel-file`, PDF uses `jspdf` with `jspdf-autotable`.
  Untrusted cell text escaped per format: CSV formula prefix, Markdown
  backslash escapes, HTML entities plus CSP meta tag. Export disabled
  while shown column loads, Download while export runs. Download URL
  lives 40 s.

#### Package data

- **Last commit** column: newest default-branch commit date within past
  year, GitHub repos only, hidden by default. One request per repo, shared
  across its packages; last good value kept for offline use.
- **Failed lookups** show `?` with error as tooltip; `-` now means only
  "no data". **Retry failed fetches** button below each table refetches
  rows that failed, are stale or have failed lookup.
- **Health score** column, 0 to 100 with good, fair or poor band. Inputs:
  release age, deprecation, outdated version, maintainer count, open issue
  ratio, vulnerabilities. Uses only data row already has; tooltip lists
  signals used.
- **Offline fallback**: failed live lookup -> row shows last value stored
  in IndexedDB, with **stale badge** and its date. Stale row refetches on
  history revisit.

#### Drill-down and history

- **Share links**: address bar carries loaded URL, drill-down and
  workspace chain as `?step=` params. Page replays them on open.

#### Input and loading

- **GitHub `/blob/` and `/tree/` URLs** load file or folder
  `package.json` at that ref, not repo root.
- **Responsive layout** down to 360 px: only table scrolls sideways, with
  pinned first column. Inputs, modals, source tree and settings menu fit
  phone width.
- **Monorepo workspaces** for GitHub repo URLs: **Workspace select** lists
  folders matched from `workspaces` or `pnpm-workspace.yaml`, loads picked
  workspace's `package.json`. Matching work and list length capped, so
  crafted repo cannot stall tab.

#### Settings and token

- **Themes** Green, Light and System, plus **font and padding scales** in
  settings menu.
- **GitHub token** stored AES-GCM encrypted under non-extractable
  IndexedDB key, with **rate limit check**. Build-time
  `VITE_GITHUB_TOKEN` gone, so bundle never carries token.
- **Settings menu** behind gear icon: GitHub token, fetch timeout,
  concurrency, CORS proxy. Persisted settings store keeps them.

### Changes

#### Icons

- **Column icons** (Lucide, ISC) in table headers, column picker, export
  form and summary card. Each column gets own icon; date columns share
  calendar base. Shrunk headers show icon plus abbreviation.
- **Source Code link** cell shows external-link icon, not "link" text.
  **Load** action uses down arrow, same as Fetch; magnifier moves into
  **search box**.
- Icons on **accordions** (Columns, Deps, Dev Deps, package.json),
  **settings** sections and buttons, **source tree** folders and files,
  error banner, workspace picker and export Download button.

#### Modals

- **Modals** slide in from screen top to center while backdrop fades in,
  and slide back up on close. **Columns accordion** and **Filters panel**
  slide open and closed. Reduced motion setting drops slide.
- Every **modal** has centered **title** on top, close button on right.
  Titles: package name for View, "Source of" package for its tree, "Deps
  of" or "Dev Deps of" package for expanded table, plus Export and Network
  logs. Dialogs drop own headings.
- **Modal backdrop and shadow** follow theme via `--modal-backdrop` and
  `--modal-shadow`: green tint in light theme, dark theme unchanged.

#### Package data

- **Actions column** after Name: View, Load and Reload buttons per row,
  drawn as SVG icon components. Column drag handle is SVG grip, centered
  on column name. Clicking row or Name cell no longer opens or loads
  anything.
- **Section headers** of Deps, Dev Deps and package.json get border and
  soft green hover.
- **Expand table** and **Retry failed fetches** buttons sit right-aligned
  below each table.
- **Column toggles** keep table on screen. Hiding column fetches nothing.
  Newly shown column shows **loading icon** in its cells until data
  arrives. Hiding column during full table load, e.g. revisit retrying
  failed rows, no longer stops load. Hiding column during **Retry failed
  fetches** no longer drops retried rows.

#### Input and loading

- **Layout tweaks**: one-sentence app description above URL input.
  Terminal titlebar sits flush with page top and sides. Main title gets
  bigger top and bottom margin. Columns accordion starts open. Bold
  package name heading -> plain "Showing dependencies for `name`:" line,
  name in `<pre>`. Shrink columns checkbox moves inside Columns
  accordion, below column list. Search box widens 260 px -> 480 px and
  grows taller. Settings panel spaces out sections (34 px) and items
  (24 px), View network logs button spans
  full width with centered text. Network log Actions column centered.
- **Column abbreviations** set per column, standard short forms where
  one exists: VER, OOD, HS, WDL, SRC, TREE, STAR, OPR, CPR, OIS, CIS, DEPS,
  LIC, DEPR, VULN, GZIP, MAINT. Other labels keep initials fallback.
- **package.json accordion** reads "package.json of `name`", plain
  "package.json" for package without name. `<pre>` text uses own
  monospace font, distinct from Courier New body text.
- **Search without match** shows full-width "No dependencies matched
  search" row. Table empty before search keeps "No dependencies".
- **SVG icons** replace text glyphs: Fetch, Paste from clipboard, Expand
  table, Back, Forward, modal close, sort arrows, file tree folders and
  license warning in table cells. Exports keep `⚠` text.
- **Export button** per table, right of Expand table. Dialog opens with
  only that table checked; other table stays checkable.
- **Page width** follows screen with 10% margin each side, full width at
  1024 px and below. Expanded table and source tree modals grow with it.

#### Source tree

- **Source tree** lists max 20,000 entries; **file viewer** shows files up
  to 2 MB. Truncated notice now covers npm tarballs too.
- **Tarball download** streams into gunzip, so oversized or endless body
  cannot exhaust memory.

#### Settings and token

- **Settings menu** width doubled -> 720 px, capped at screen width.
  Section order: Display, Network, GitHub token, with wider gaps.
- **Theme** resolves to `data-color-scheme` in `main.js`; `light-dark()`
  dropped so themes render on browsers without it.
- **Settings dropdown** opens with Vue state and absolute CSS, not Popover
  API, so older Safari and Firefox can close it.
- App mounts after 2 s even when IndexedDB **token load** hangs. Late
  token applies through refetch.

### Fixes

#### Package data

- **Table header icons**: column icon, column name and drag handle share
  one vertical center.
- **Stored lookups** with wrong shape or malformed save time ignored, so
  corrupt record shows live error, not odd cell text.
- **npm registry documents** validated with zod: field of wrong type reads
  as missing, not failing whole row.
- **Downloads, OSV, Bundlephobia, star and issue-count answers**
  validated with zod too: field of wrong type reads as missing, not odd
  cell text. Shared `lenient` helper moves to `utils/lenient.ts`.
- **Malformed GitHub tree, `/rate_limit` or commits answer** shows "The
  server sent an answer in an unexpected format." in source-tree modal,
  token status or failed lookup, not raw engine error or Zod dump.
- **OSV paging** capped, stops on any repeated page token.
- **Repo slug** parsed from URL path only, so query or hash cannot swap
  repo.
- **GitLab subgroup repos** (`group/sub/project`) parse whole project
  path, so stars, source link and repo URL input reach right project.
  Reserved GitLab segments (`-`, `blob`, `tree`, ...) end project path.
- **GitHub blob and tree URLs** with encoded `/` (`%2F`) in a path
  segment rejected, so `%2F..` cannot load another repo's files under
  shown repo name.
- **Empty or dot package names** (`""`, `.`, `..`, also via `npm:`
  alias) show error row "is not a valid npm package name", no longer
  npm's total downloads as package's own.
- **Publish times** read from registry `time` own keys only, so range or
  latest tag named like `constructor` no longer turns version date into
  Function.

#### Source tree

- **Tarball root folder** dropped whatever its name, as npm does.
  DefinitelyTyped tarballs (`@types/node` wraps files in `node/`) no
  longer show extra top folder.
- **PAX global header** `g` skipped, no longer drops pending long path.
  Tar typeflag `X` named Solaris extended header.
- **Tarball response** without body reports corrupt tarball, not raw
  `TypeError`.
- **File tree paths** deeper than `MAX_FILE_TREE_DEPTH` get translated
  error, so crafted tarball cannot overflow call stack.
- **Tarball download** aborts once source-tree modal closes or shows
  another tree, so abandoned download no longer runs to timeout or size
  cap.
- **GitHub file viewer** caps raw file read at 2 MB while it streams, so
  file with missing or wrong size in tree listing cannot exhaust tab
  memory.

#### Input and loading

- **Workspace load failure** shows its own reason (rate limit, timeout,
  size cap). Only missing `package.json` (404) shows workspace not-found
  message.
- **URL input sync** passes absolute URL to `history.replaceState`, so it
  works when app is served under path starting with `//`.
- **Workspace raw file URLs** encode branch, so ref holding `#` or `%`
  lists and loads workspaces.
- **10 MB cap** on package.json and pnpm-workspace.yaml reads from URL,
  repo raw files and workspaces. Share link to endless or huge file no
  longer exhausts tab memory; it shows "This package.json is larger than
  10 MB, too large to load." Oversized pnpm-workspace.yaml shows existing
  workspace check notice.
- **File upload** over 10 MB shows same too-large error before read,
  so huge file no longer fills tab memory. **Clipboard text** over 10 MB
  in UTF-8 gets same error before JSON parse and history copy.

#### Export

- **XLSX cells** cut to Excel's 32,767-character limit, header cells
  too, so long dependency list or deprecation notice no longer makes Excel
  repair file.
- **Export file name** slug capped at 200 characters, so long package
  name no longer fails default CLI export with ENAMETOOLONG.

#### Table

- **Sort on hidden column** ignored while column stays hidden, so rows no
  longer follow order nothing on screen shows.

#### Drill-down and history

- Toggling **columns** back mid-fetch keeps cached rows. Abandoned fetch
  stops, no longer overwrites them.
- **In-flight entry fetches** discarded on token or proxy change, so back
  navigation cannot restore stale rows.
- Fetch start clears **previous entry's rows**, so empty list does not
  show stale dependencies.
- **Retry of failed rows** stops starting rows once entry changes or
  newer fetch replaces it, so navigation no longer leaves it fetching.

#### Settings and token

- **Token** set while GitHub lookups run, e.g. loaded after 2 s mount
  timeout, now applies to them. Refetch no longer reuses anonymous,
  rate-limited requests.
- **Token save** waits for IndexedDB commit. Failed save purges
  half-written key and ciphertext.
- **Stored token** survives IndexedDB failure on load; only corrupt data
  or lost key purges it.
- **Verify result** dropped when token changed meanwhile, so purged token
  never shows stale quota.
- **Two open tabs** no longer undo each other's settings and column
  preferences: each tab takes over values another tab saved (`storage`
  event) before its own next whole-object save.
- **Token save and purge** never overlap: Save and Purge stay disabled
  while one runs, and a second submit is ignored. Double submit could pair
  one run's key with other's ciphertext, losing token on reload; purge
  mid-save could leave saved token behind.
- **Config integers** above 2^31-1 rejected, so huge timeout cannot
  overflow timer and abort every fetch.
- **Repo lookups** read GitHub headers after registry answer, so token
  purged or saved mid-row applies. Purged token no longer reaches stars,
  commits or issues lookups, nor leaves private repo data in store.

#### CLI

- **Mistyped file path** (`./x.json`, `/x`, `dir/package.json`) reports
  missing file instead of querying npm and reporting missing package.
- **Pipe or device source** (`/dev/stdin`, `<(...)`) read as file, no
  longer looked up as npm package.
- **Relative `XDG_CACHE_HOME`** ignored per XDG spec, so cache never lands
  under working dir.
- **package.json file read** capped at 10 MB, so file symlinked to
  `/dev/zero` exits 1 instead of hanging.
- **FIFO at default export name** fails with ENXIO and exits 1, no
  longer blocks forever waiting for reader.
- **stdout write error** other than broken pipe (ENOSPC on
  `> /dev/full`) prints its message and exits 1, no stack trace.

#### Network

- **Unread bodies** of 404 and error responses cancelled, so Node fetch
  frees their connections; run of registry 404s in CLI no longer exhausts
  sockets.
- **Found GitHub release tag** body cancelled too, so Node fetch frees
  its socket before garbage collection.

### Security

#### CLI

- **Invalid JSON error** drops input excerpt V8 adds (whole input when
  short). Repo symlinking `package.json` to secret file cannot leak its
  start into CI logs; web app paste error loses excerpt too.
- **Bidi controls** (U+061C, U+200E-200F, U+202A-202E, U+2066-2069)
  from package data are stripped from CLI output too, so hostile text
  cannot reorder what terminal line shows (Trojan Source).
- **Directory source** reads its `package.json` only as regular file.
  Repo cannot plant FIFO or symlink to `/dev/tty` there to hang CLI past
  any timeout; exits 1. File path named directly may still be pipe or
  device.
- **Terminal control characters** (ESC, BEL, C1) from registry data and
  package.json are stripped from CLI output, so hostile package text
  cannot drive terminal (OSC 52 clipboard write, hidden lines).
- **Lookup cache** is owner-only (dir 0700, files 0600), since token
  lookups can hold private repo metadata. Tmp file opens with `wx`, so
  planted symlink is never followed; failed write removes it.
- **Default export file name** (`<package>-dependencies.<ext>`,
  `<package>-report.pdf`) opens with `O_NOFOLLOW`. Repo with planted
  symlink at that name cannot redirect write to another user file; CLI
  exits 1. `--output` still follows symlinks, so `/dev/stdout` works.

#### Export

- **CSV** also prefixes `'` to formula starts after `;`, so Excel in
  `;`-separator locales (de, fr, nl) cannot split registry text into own
  cell and run it as formula.
- **Markdown** escapes `$` in cells and leading block markers in report
  lines, so registry text cannot render as math, headings or lists.
- **File name** slug collapses dash runs: long dash names no longer freeze
  tab on regex backtracking.

#### Network

- **`Authorization` requests** go only to `api.github.com`.
  `fetchWithTimeout` refuses any other origin, so GitHub token cannot
  reach another host.
- **CORS proxy URL** with `user:password` rejected, so credentials never
  stored or echoed in fetch errors.
- **Origin-only `Referer`** (`strict-origin`) on every fetch and on
  dependency source link. Share link steps and `inputUrl` secrets no
  longer reach API, tarball or repo hosts, even when host asks for full
  referrer.

#### Source tree

- **PAX `=` search** bound to its record; **tree paths** normalized by
  split. Stops quadratic parsing and slash-run ReDoS.

#### Package data

- **Repo URL over 2,048 characters** yields no repo slug. GitLab subgroup
  pattern scanned crafted registry `repository` URL repeating
  `gitlab.com/` in quadratic time: 88 KB froze tab or CLI for 5 s.
- **Semver regex** anchored at digit-run start to stop quadratic scan.

#### Drill-down and history

- **Share link replay** stops **table fetch** of each entry it passes, so
  long link cannot multiply requests or burn GitHub quota.

#### Settings and token

- **Token purge** also clears **cached and stored lookups**, so private
  repo data does not outlive token. In-memory token goes first. Lookup
  still in flight at purge saves nothing.

#### Tooling

- **npm `overrides`** pin `glob` ^14.0.6 + `minimatch` ^11.0.9 under
  `@vue/test-utils` -> js-beautify, clearing moderate dev-only advisories
  GHSA-3g3m-2fjr-6pw4 + GHSA-g3hv-75wg-m249.
- **`.env` files** ignored by git.

### Refactors

#### Code structure

- **Folders**: icon components + icon maps -> `src/app/components/icons/`;
  app utils -> `storage/`, `pageUrl/`, `dom/`; core utils -> `async/`,
  `format/`, `health/`, `package/`.
- **HTTP helpers**: `requireOk` (non-2xx -> discard body + throw) shared by
  `fetchText`, `fetchIfFound`, GitHub rate limit + tree, npm tarball and
  GitHub file reads. `fetchSourceTextIfFound` serves repo file + workspace
  package.json + pnpm-workspace.yaml reads; `readStreamTextUpTo` caps
  source and viewed file text. `githubRawFileUrl` encodes ref itself.
- **Repo lookups**: `trackedRepoLookup` + `lookupRepo` replace 3
  near-identical wrappers; star, commit and source tree column lists named
  once. Issue count + commit activity types derive from `PackageInfo`.
  `parseVersionPair` shared by `isVersionOutdated` + `majorVersionsBehind`.
- **Label helpers**: `columnLabel`, `healthFilterSectionLabel`,
  `healthFilterPresetLabel`, `dependencyListTitle`, `packageTitle` replace
  message key templates repeated across core, CLI and app. Report tables
  built via `table()` block helper.
- **Offline store**: `storedLookupOf` + `parseStoredLookup` shared by
  IndexedDB and file stores; `StoredLookupSchema` unexported.
- **CLI**: exit codes, env names, cache dir and report kinds in
  `src/cli/constants.ts`; `execute` split into `executeReport` +
  `executeExport`.
- **App**: `useExportLock().exportFile` holds lock, failure flag, render
  and download for export + report dialogs; Markdown report save locks too.
  `loadTablesWithRows` moved to `src/app/utils/tableRows.ts`. Settings
  menu scale + number inputs and workspace notes render from lists. App
  table sections built via `tableSection`.
- **Constants**: GitHub git-trees entry types in `src/core/constants.ts`.
- **Comments**: empty line before each comment that follows code.
- **`npmPackage.ts`** split into `npmRegistry.ts`, `osv.ts`,
  `bundlephobia.ts` and `trackedLookup.ts`; `defineLookup` registers each
  cache for `clearPackageInfoCache`, and api layer no longer imports
  `tableColumns`. **`fetchIfFound`** (404 -> `null`, other errors throw)
  shared by `fetchJson`, `findFirstFound` and single-URL fetches.
- **CLI text** (usage, argument errors, invalid proxy, invalid config
  int warning) moved into `en.json` sections `cli` and `config`.
- **Shared types + guards**: `isPackageError` replaces 7 inline
  `"error" in row` checks, `DependencyTable` replaces 4 copies of table
  shape, `isStoredKeyChange` shared by settings and column preference
  storage listeners. Typed props on `DependencyCell`,
  `PackageSummaryCard`, `FileTreeItem`. 28 unused type exports + `CliTable`
  dropped. `LEADING_COLUMN_COUNT` names table colspan offset;
  `NUMBER_LOCALE` -> `DISPLAY_LOCALE`.
- **CLI exporter** resolved once in `parseOutputOptions`
  (`src/cli/options.ts`); `run.ts` drops second `EXPORTERS` lookup. CLI
  tests share package.json + credential proxy URL constants.
- **Settings validation** shared by app and CLI: `isConfigInt` +
  `readPositiveInt` in `src/core/utils/configInt.ts`, `isProxyUrl` in
  `src/core/utils/url.ts`, `StoredLookupSchema` in
  `src/core/utils/memoizeLookup.ts`, `parsePackageJsonText` (JSON parse +
  schema + messages) in `src/core/utils/packageJson.ts`. oxlint bans
  `vue` and `src/app` imports in `src/cli` too. CLI tests share
  `tests/helpers/cli.ts`.
- **`src/core` + `src/app` split**: `src/core` holds fetch and data
  logic (api, formatting, health, columns, export renderers, i18n, domain
  types); `src/app` holds Vue app, settings, storage, network log, share
  state and download helper. `constants.ts` split in two; tests mirror
  layout under `tests/unit/core` and `tests/unit/app`. XLSX export uses
  `write-excel-file/universal`. **Boundary checks**: `src/core/tsconfig.json`
  type-checks core without DOM types, oxlint bans `vue` and `src/app`
  imports in core, vitest runs core tests in Node and app tests in jsdom.
- **Core runtime seam** `configureCore()` in `src/core/runtime.ts`: API
  code reads proxy, timeout, concurrency and GitHub token through it,
  request subjects pass through `trackSubject`, offline lookups through
  `lookupStore`. `src/app/coreBinding.ts` plugs in app settings, Vue
  `reactive` and IndexedDB store. Rejecting store `load` or `save` never masks
  live error; `fetchUrlSource` rejects non-http(s) URLs; frozen
  `CORE_SETTINGS_DEFAULTS`. **`api/packageJsonSource.ts`** holds URL,
  dependency and workspace package.json loads moved out of
  `usePackageJsonSources`; `toPackageInputs` joins `utils/packageJson.ts`.
- **`usePopover`** composable holds settings menu Escape and
  outside-click close.
- **`.inline-pre`** lives in global `style.css` beside `code`. App
  integration and e2e tests share `shownPackageName` helper instead of
  repeating "Showing dependencies for" sentence.
- **`TextWrapped`** component holds click-to-expand for long text:
  ellipsis, zoom-in cursor when clipped, zoom-out when expanded.
  `maxLength` prop sets clip width in characters. Dependency tables and
  network log both use it.
- **Network log helpers** shared with existing code: `lookupKey` keys
  request subjects and offline store. `bearerAuthorization` and
  `HTTP_HEADER_AUTHORIZATION` build GitHub headers and replays.
  `formatKilobytes` formats bundle and log sizes.
  `--modal-content-padding` pads every modal. Network log tests share
  `networkLogEntry` fixture.
- **`memoizeLookup`** and its `Lookup` helpers -> `utils/memoizeLookup.ts`.
  Each lookup passes its stored-value schema, so result needs no cast.
  `loadFromSource` takes options object, **`--warning`** color joins
  `style.css`, share link and history tests share helpers.
- **`var()` fallback colors** removed from component CSS; `style.css`
  defines every variable for both themes.
- **Inline SVG icons** -> `IconUpload.vue` and `IconGear.vue`.
- **npm license schema** -> `utils/license.ts`; `NpmLicenseField` inferred
  from it.
- **Named constants** replace literals: Playwright dev server settings,
  `GITHUB_HOST` in `github:` shorthand URL, OSV page cap, config integer
  limit, shared-prefix names for storage keys and tar bytes.
- **Shared helpers**: `settle` for package fetches, IndexedDB promisify
  helpers, percent formatter, `isConfigInt`, `isRepoHostUrl` in repo URL
  utils.
- **`SourceTreeRef`** and **`DependencyRow`** -> `types.ts`, so domain
  types do not import from api layer.
- **`main.js` startup steps** are named functions; modal content has
  `ModalContent` type.
- **Export lock** of Report and Export dialogs -> `useExportLock`
  composable.
- **Report `isoDate`** -> `fmtIsoDate` beside `fmtDate`;
  `NetworkLogDialog` reuses `fmtList`.
- **History**: one `currentEntry` helper; `replaceRows` and `rowKey` ->
  pure `utils/packageJsonHistory.ts`.
- **`splitNameAndRange`** in `npmSpec.ts` shared by share-step parse and
  npm alias resolve.
- **Capped byte reads**: `readBytesUpTo` and `readSourceStreamText` in
  `utils/bytes.ts` shared by `gunzip`, `readSourceText` and CLI file read.
  Stream erroring while `gunzip` cancels it now reports corrupt tarball.
- **`REFERRER_POLICY`** -> `constants.ts`, bound in `DependencyCell.vue`.
  CLI usage text takes `ENV_*` names from `coreBinding.ts`.
- **`loadTablesWithRows`** in `utils/packageJsonHistory.ts` shared by
  export dialog and report. `fmtNumber` no longer exported.
- **`parseTime`** + **`subtractMonths`** -> `utils/date.ts`, shared by
  health filters, health score and date cells.
- **`markdownTableLines`** shared by Markdown exporter and report renderer.
- **`refetchAllEntries`** clears lookup caches itself; token and proxy
  watchers drop own clear call. `hrefWithInputUrlParam` sets `inputUrl`
  through `URLSearchParams`; `withInputUrlParam` removed.
- GitHub **rate limit** fetch handles failed response in one branch.
- CLI report kinds and `package.json` file name are named constants
  (`REPORT_KIND_MARKDOWN`, `REPORT_KIND_PDF` in `src/cli/options.ts`).
- **`markdownCell`** + **`markdownTableLines`** -> `utils/markdown.ts`,
  **`pdfText`** + **`pdfTableContent`** -> `utils/pdf.ts`, so report
  renderers no longer import from export format modules. Both PDF writers
  share table head, body and header fill. `MARKDOWN_MIME_TYPE` ->
  `constants.ts`.
- **`slugFileBaseName`** -> `utils/fileName.ts`; export and report file
  names both call it, so `buildReport` no longer imports export builder.
- **`activeHealthFilters`** exported with chosen preset; report filter
  labels use it instead of repeating active preset lookup.
- **`dependencyInputsOf(pkg, list)`** in `utils/packageJson.ts` maps
  table id to its package.json field. History composable and CLI drop own
  `deps` -> `dependencies` mapping; `toPackageInputs` no longer exported.
- **npm lookups** each defined once (`lookupDefinition`: kind, cache,
  stored schema) and run through `trackedLookup`, so kind name no longer
  repeats per call and `clearPackageInfoCache` loops over `LOOKUPS`.
- **History composable**: `showLoadedRows`, `isFullFetchRunning` and
  `moveInHistory` replace repeated row-apply, loading-check and
  back/forward steps.
- **`isDataColumn`** in `utils/tableColumns.ts` shared by export builder
  and export dialog instead of repeating button-column check. Initially
  hidden column comment now names `lastCommitDate` too.
- **`NETWORK_LOG_URL_MAX_LENGTH`** + **`DOWNLOAD_URL_REVOKE_DELAY_MS`** ->
  `src/app/constants.ts` beside other UI timings and caps.

### Tests

#### Coverage

- **Table-driven tests** via `it.each`/`describe.each` for cell formatters
  and column preference storage; `fmtStaleNote` covered; shared
  `PACKAGE_JSON_URL` in `tests/helpers/requests.ts`.
- Tests for **CLI export file name**: dangling symlink and pdf report
  symlink refused, hostile package name stays in working dir, unnamed
  package default name, `--no-dev` in export file.
- Tests for **network log subjects**: each lookup kind tags its requests
  with row name and columns. Source tree download and its lazy file fetch
  do too. `clearPackageInfoCache` starts fresh subjects. Failed replay
  logs new failure entry. Open **network log modal** shows its headers and
  adds packages joining shared lookup. Its **retry button** on real failed
  request refetches table row, in App and in e2e.
- Tests for **offline store**: stored issue counts and release tag,
  hanging IndexedDB on read and save. E2e reload during registry outage
  shows **stale badge** and health score. Saved column preferences keep
  **health column** hidden and last.
- Tests for **tar edge cases**, **source tree viewer**, URL sync under
  `//` path, tooltip, file tree item, truncated table cells. Tests only
  restating constant removed.
- **History tests** stop their watchers after each test.
- Tests for nested **body scroll lock** count. E2e Filters tests find
  panel by `region` role; phone test checks width only.

#### Tooling

- **Test lifecycle in shared setup**: `recordRequests` stops on test end,
  app setup auto-unmounts wrappers and resets `localStorage`, body DOM and
  address bar; `runInTestScope` stops effect scopes.
- **Shared test helpers**: `stubFetchDeferred`, `stubFailingFetch`,
  `stubHealthyFetch`, `fetchNetworkError`, `COLUMN_KEYS`,
  `writeTempPackageJson`, `nextTask`; e2e `fulfillJson`. Column gating,
  search and null field tests table-driven.
- **Shared test helpers**: IndexedDB stub, settings reset, token and rate
  limit fixtures, `stubFetchByUrl`, `fetchCallsTo`, minimal registry
  document. In-memory `fakeLookupStore`, so core offline-fallback tests
  no longer import app IndexedDB store. Shared `stubDownload`,
  `buttonWithText` and `VIEWPORT_PHONE_SMALL` replace local copies; test
  hooks repeating Vitest restore config dropped.
- **Vitest config** restores spies and stubbed globals; e2e mock routes
  built from API constants.
- **`stubFetchWith`** helper replaces 42 inline fetch stubs in 13 files.
  Its answer gets `(url, init)`, so async fetch stubs need no own
  `vi.fn` + `stubGlobal` pair.
- **Test setup** files of `core` and `app` projects clear lookup caches
  before each test; five per-file hooks dropped.
- **`registryDocWith`** fixture builds registry docs from
  `minimalRegistryDoc` in npmPackage tests. E2e specs share **`openApp`**
  helper (`goto` + expand all sections). Raw URL tests of GitHub, GitLab
  and Codeberg run as one table.
- **`REQUEST_URL`** in `tests/helpers/requests.ts` replaces 45 repeated
  request URL literals in http + network log tests. File name slug cases
  move to `fileName.test.ts`.

### Build and tooling

#### Tooling

- **Playwright output** moved `test-results/` -> untracked `tests/results/`.
- **CI/CD workflow** `.github/workflows/ci.yml`: lint, format check,
  typecheck, unit tests, web + CLI builds and e2e tests on every push and
  PR. Green run on `main` deploys to **GitHub Pages** at
  **`package-json-info.js.org`**.
  `.nvmrc` pins Node 26. **Vercel** setup steps in `docs/DEVELOPMENT.md`.
- **oxlint `curly: all`** enforces braces on every block.
- **`npm run test:coverage`** reports coverage with `@vitest/coverage-v8`
  into `tests/coverage/`. `TEST_TIME_SCALE` env stretches timing-test
  bounds under instrumentation.
- **Commit bodies** dropped from `main` history with `git filter-repo`.
  Each commit keeps only subject, so this changelog holds detail.
- **`npm run typecheck`** runs vue-tsc in strict mode over sources, tests
  and config files, with new `tsconfig.json`.
- `en.json` imported with type attribute so Playwright can load specs
  pulling in i18n.

### Docs and licensing

#### Docs

- **`README.md` WEBUI section** shows screenshots of dependency tables,
  dependency info, source tree, report, network logs and settings.
  `screenshots/` now tracked; screenshot run adds **summary**, **source
  tree**, **report** and **network logs** shots, waits for loaded data and
  finished modal transitions.
- `DEVELOPMENT.md` documents **core and app split**: layout,
  `configureCore()` seam, boundary checks, two Vitest projects.
  `ROADMAP.md` plans **CLI** in `src/cli`.
- Docs follow standard layout: **`KNOWN_ISSUES.md`** split from
  `NOTES.md`, changelog grouped by month, scope and area.
- Planned work moved out of `FEATURES.md` -> **`ROADMAP.md`** and
  **`IDEA.md`**. Open audit gaps recorded in `NOTES.md`.
- `DEVELOPMENT.md` documents test helper layout, shared types and docs
  folder.

## 2026-10

### Features

#### Package data

- **OSV result pages** followed for full vulnerability count.
- **npm alias specs** resolve to real registry package.

#### Source tree

- **GNU long-name tar entries** read for paths over 100 characters.
- **Notice** shows when GitHub lists source tree only in part.

#### Network

- **Network requests** abort after configurable timeout. Numeric env
  settings validated at startup.

### Changes

#### Package data

- **Version data and date** resolve from leading semver of range.
- **GitHub release tag** lookup uses pinned version and exact ref, not
  raw range or prefix match.
- Failed optional lookup falls back **per field**. Rate limits and
  outages no longer cached as missing data.

#### Input and loading

- **Repo URLs** accept `.git` suffix, query and any host case.
- **URL input** rejects blank value and value without http(s) scheme.
- **Address bar sync** of URL input debounced.

#### UI and theme

- **CSS classes** renamed to BEM `block__element--modifier` form.

### Fixes

#### Package data

- **Failed package rows** show their error and get refetched.
- **Async memo cache** evicts only its own failed request.

#### Source tree

- Truncated or corrupt **tarball** fails instead of showing partial tree.
  Undecodable one reports as corrupt, not blank error.
- **PAX tar records** parsed as bytes, so non-ASCII paths work.
- **Submodule entries** left out of GitHub source tree.
- **Stale results** ignored in source tree browser; same file selectable
  again.
- **Duplicate tree nodes** and invalid dates fixed.

#### Drill-down and history

- Only latest **`package.json` load** applies. Dependency fetch applies
  only to entry that started it.
- **Stale error banner** cleared.

### Security

#### Source tree

- **Unpacked tarball size** capped to stop gzip bombs.
- **npm tarball** fetched only from http(s) URLs.

#### Package data

- **Repo host** matches only as whole hostname. Owner and repo limited to
  host name characters.
- **Source links** from npm data shown only for http(s) URLs.

#### Tooling

- vue, oxfmt and transitive dependencies bumped past known advisories.

### Refactors

#### Code structure

- **Network code** split into api layer; components and tests
  deduplicated.
- **Loaded `package.json`** validated with zod schema; its types derive
  from that schema.
- **Shared helpers**: `settle` for load-then-check-staleness flows,
  first-found URL probing, `parseRepoSlug` for repo URL input, byte
  concat, `pinnedVersionOf` in semver utils.
- **Code style pass** over `src` and tests: braces on all conditionals,
  early returns, named checks replacing comments, sorted CSS properties.
- **History entry rows** typed as `PackageInfo` or `PackageError`;
  composable parameters typed.

#### i18n

- **User-facing text** moved into i18n message catalog.

### Tests

#### Tooling

- **HTTP status constants** and response builders shared across tests;
  test titles shortened.

### Docs and licensing

#### Docs

- **`INTENT.md`** added: purpose, principles, non-goals.
- Docs reworded; non-ASCII dashes in README -> hyphens.

## 2026-09

### Features

#### Dependencies table

- **Package summary card** opens in modal on row click.
- **Clickable Name cell** replaces Actions column.
- **Long text cells** truncate, click expands; version columns excluded.
- **Fullscreen expand modal** for dependencies table.
- **Drag to reorder** table columns.
- **Shrink columns** preference abbreviates column labels.
- **Column visibility** persists in `localStorage`.
- One shared **search box** replaces per-table search boxes.
- **Loading row** shows while `package.json` swap is in flight.

#### Source tree

- **Source Code Tree column** opens browsable source tree.

#### Input and loading

- **URL input** syncs with `?inputUrl=` query parameter.
- **`package.json` viewer**: raw `<pre>` text -> vue-json-pretty.
- Current **package name** shows above tables.

#### UI and theme

- **Retro terminal theme**, with icons on input buttons and uppercase
  button labels.
- **Tooltip component** replaces native `title` tooltips.

### Changes

#### Dependencies table

- **Numeric columns** use comma-separated thousands; dates drop weekday.
- **Table layout**: every column but Name centered, green grid, status
  row inside table, centered loading and empty messages.
- **Table headers** do not wrap. Sort trigger is plain text, icon on
  right.
- **Columns panel** uses responsive grid.

#### UI and theme

- **Accordions** for Deps, Dev Deps and `package.json` open by default.
- **Toolbar rows** use flex layouts. Search row sits below package name;
  search input wider.
- Expanded table bound to screen size; source tree modal has green
  border.

### Fixes

#### Dependencies table

- Comma-formatted numbers and weekday-free dates, lost in merge, restored.

### Refactors

#### Code structure

- **Vue components** split into separate `.vue`, `.ts` and `.css` files.
- **Composables** and pure row logic extracted from app component.
- **Modal component** reusable, owned by `App`. `DependenciesTable` owns
  its column knowledge.
- `hiddenColumns` -> `visibleColumns`.

### Build and tooling

#### Tooling

- Test scripts disable Node's experimental webstorage global.

## 2026-08

### Features

#### Input and loading

- **Four `package.json` input methods** with validation and loading state,
  later merged into one URL row and two action buttons.
- **Git URL input** supports GitLab and Codeberg next to GitHub.

#### Dependencies table

- **Search box** filters table by package name.
- **Column visibility panel** with floor of two columns. Hidden columns
  make no network requests.
- **Click to sort** on numeric and date columns.
- **Accordions** for Columns, Deps and Dev Deps.

#### Package data

- **Enrichment columns**: closed PR and issue counts, dependency list,
  other nice-to-have data.
- **Star counts** from GitLab and Codeberg next to GitHub.
- **In-memory cache** for package metadata lookups.

#### Drill-down and history

- **Load column** drills into row's own `package.json`.
- **History navigation** with back and forward buttons, shown once more
  than one entry exists.

### Changes

#### Dependencies table

- Columns backed by third-party services hidden by default.

### Fixes

#### Dependencies table

- Invalid table markup fixed.

### Security

#### Tooling

- nanoid and postcss bumped to patched versions.

### Tests

#### Coverage

- **Unit tests** for npm and GitHub metadata fetcher, parsing and caching
  helpers. **Component tests** for `DependenciesTable`.
- **Playwright e2e tests**, including horizontal table scrolling.

#### Tooling

- Tests live in one `tests/` tree. **Screenshot script** captures UI for
  visual review.

### Build and tooling

#### Tooling

- **oxlint** and **oxfmt** added; codebase reformatted.
- **Vitest** and **Playwright** added.

### Docs and licensing

#### Docs

- README documents project goals, must-have and optional features.
