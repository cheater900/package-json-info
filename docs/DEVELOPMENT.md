# Development

## Code layout

| Path                                | Purpose                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `src/core/`                         | Framework-free logic shared by web app and CLI. No Vue, no DOM, no `src/app` imports.                         |
| `src/core/runtime.ts`               | `configureCore()` seam: settings, request subject wrapper, offline lookup store.                              |
| `src/core/api/`                     | Network code: npm registry, repo hosts, OSV, Bundlephobia, source trees, package.json sources.                |
| `src/core/utils/`                   | Data helpers: columns, URLs, repo URLs, bytes, file tree, config ints, lenient parse.                         |
| `src/core/utils/async/`             | Delay, settle, memoized lookups with offline store.                                                           |
| `src/core/utils/format/`            | Dates, percents, cell text, file names, Markdown, PDF.                                                        |
| `src/core/utils/health/`            | Health score and health filters.                                                                              |
| `src/core/utils/package/`           | package.json parse, npm specs, semver, license, tar, workspaces.                                              |
| `src/core/export/`                  | Table export: row-to-text builder, format registry.                                                           |
| `src/core/export/exporters/`        | One file per export format: CSV, XLSX, Markdown, HTML, PDF.                                                   |
| `src/core/report/`                  | Dependency report: builder over filter sections, Markdown and PDF renderers.                                  |
| `src/core/i18n/`                    | `t()` message lookup. All text lives in `locales/en.json`.                                                    |
| `src/core/constants.ts`             | API base URLs, repo hosts, limits, health weights, display constants core uses.                               |
| `src/core/types.ts`                 | Shared domain types: package input, info, error, row, source tree ref.                                        |
| `src/app/`                          | Vue web app.                                                                                                  |
| `src/app/main.js`                   | App entry point. Binds core, decrypts GitHub token, then mounts `App.vue`.                                    |
| `src/app/coreBinding.ts`            | `bindCore()`: feeds app settings, Vue `reactive` and IndexedDB store to core.                                 |
| `src/app/App.vue`, `src/app/App.ts` | Root component: input controls, tables, history controls, shared modal.                                       |
| `src/app/constants.ts`              | Storage keys, IndexedDB names, settings options, share link limits, UI timings.                               |
| `src/app/config.ts`                 | Developer settings read from `.env` (see Configuration below).                                                |
| `src/app/settings.ts`               | User settings store (Zod-validated, in `localStorage`), in-memory token.                                      |
| `src/app/composables/`              | Vue state: column preferences, package.json history, input sources, popovers, export lock.                    |
| `src/app/components/`               | Vue components. Each has own `.vue`, `.ts` and `.css` file.                                                   |
| `src/app/components/icons/`         | Lucide icon components, column and network state icon maps.                                                   |
| `src/app/utils/`                    | Browser helpers: network log, package.json history, table rows.                                               |
| `src/app/utils/storage/`            | localStorage, IndexedDB, column preferences, token storage, lookup store.                                     |
| `src/app/utils/pageUrl/`            | Share link state, URL input sync with address bar.                                                            |
| `src/app/utils/dom/`                | File download, body scroll lock.                                                                              |
| `src/cli/`                          | Node CLI: `main.ts` entry, `options.ts` args, `run.ts` output, `coreBinding.ts`, file lookup store.           |
| `public/`                           | Static assets served as-is.                                                                                   |
| `tests/unit/core/`                  | Vitest unit tests of `src/core`, run in Node.                                                                 |
| `tests/unit/cli/`                   | Vitest unit tests of `src/cli`, run in Node.                                                                  |
| `tests/unit/app/`                   | Vitest unit tests of `src/app`, run in jsdom.                                                                 |
| `tests/integration/`                | Vitest component tests mounted with `@vue/test-utils`, run in jsdom.                                          |
| `tests/e2e/`                        | Playwright end-to-end tests. `visual/` holds screenshot run.                                                  |
| `tests/helpers/`                    | Fetch, requests, columns, IndexedDB, lookups, settings, core, CLI, share links, PDF, download, scope, timers. |
| `tests/fixtures/`                   | Shared test data: dependency rows, registry docs, tarballs, GitHub token, export doc, network log entry.      |
| `docs/`                             | Project docs: intent, features, roadmap, notes, known issues, changelog.                                      |

## Core and app

`src/core` holds every step that fetches or shapes data. `src/app` holds
Vue state, rendering and browser storage, and calls core. CLI in
`src/cli` calls same core unchanged.

Core reads host state only through `coreRuntime()` from
`src/core/runtime.ts`. Host calls `configureCore()` once to plug in:

- `settings`: getter for proxy URL, fetch timeout, concurrency and GitHub
  token. Core calls it on each request, so changed settings apply at once.
- `trackSubject`: wraps each request subject before core mutates it. App
  passes Vue `reactive`, so network log sees subjects grow.
- `lookupStore`: offline copy of last good lookups. App passes IndexedDB
  store; without one, failed lookups throw. Rejecting `load` counts as
  nothing stored, rejecting `save` loses only offline copy.

Core uses settings as given. Host validates them first: app in
`src/app/settings.ts`, CLI in `src/cli/coreBinding.ts`, both with
`isConfigInt` and `isProxyUrl` from core. CLI resolves flag > env >
default once, then plugs settings plus `src/cli/fileLookupStore.ts`
(one sha256-named file per lookup, tmp file + rename). Core API still checks its own inputs, so
`fetchUrlSource` rejects any URL that is not absolute http(s).

Each package lookup (registry document, downloads, OSV, Bundlephobia, repo
stars and issues) lives in own `src/core/api/` module and declares itself
through `defineLookup` from `trackedLookup.ts`. `defineLookup` registers
lookup cache, so `clearPackageInfoCache` clears every cache without central
list. `npmPackage.ts` combines them into `fetchPackageInfo` rows.

`src/app/coreBinding.ts` plugs these in for web app. Three checks keep core
clean:

- `src/core/tsconfig.json` type-checks core without DOM types.
- oxlint rejects `vue` and `src/app` imports under `src/core` and
  `src/cli`.
- Vitest runs core tests in Node environment.

## Stack

- Vue 3 with single-file components
- Vite for dev server and build
- Zod for package.json validation
- Built-in `t()` helper with JSON message catalogs for UI text
- vue-json-pretty for raw JSON viewer, vuedraggable for column reordering
- write-excel-file for XLSX export, jsPDF with jspdf-autotable for PDF export
- Vitest in three projects: `core` and `cli` in Node, `app` with jsdom for
  unit and component tests; fake-indexeddb stands in for IndexedDB, which
  none has
- `@vitest/coverage-v8` for coverage of `src/`, HTML report in
  `tests/coverage/`
- Playwright for end-to-end tests
- TypeScript, checked by vue-tsc (strict mode), `tsc -p src/core` and
  `tsc -p src/cli`; Vite only strips types
- Vite SSR build bundles CLI into one Node file; dependencies stay
  external
- oxlint and oxfmt for linting and formatting

## Configuration

Copy `.env.example` to `.env.local`, fill in needed values. Vite inlines
every `VITE_*` variable into client bundle. GitHub token is not build
setting: each user enters own token in settings menu, so public build
carries no token.

- `VITE_FETCH_CONCURRENCY`: default number of packages fetched in parallel
  per table. Default 5.
- `VITE_FETCH_TIMEOUT_MS`: default milliseconds before network request
  aborts. Default 30000.

Numeric settings must be positive integers up to 2147483647, largest delay
browser timers support. Other values log warning in browser console and
fall back to default.

Column visibility, column order and "shrink columns" toggle are user
settings. App stores them in `localStorage`. `src/app/settings.ts` also stores
there: CORS proxy, fetch timeout, concurrency, theme, font size and padding.
`.env` values only seed defaults for timeout and concurrency.

`src/app/utils/storage/githubTokenStorage.ts` keeps GitHub token AES-GCM encrypted: IV
and ciphertext in `localStorage`, non-extractable key in IndexedDB database
`package-json-info`. `main.js` decrypts token into memory before mounting
app. Wait is at most `TOKEN_LOAD_TIMEOUT_MS`, since IndexedDB can hang.
Late token refetches tables.

`src/app/utils/storage/lookupStore.ts` keeps last good answer of each metadata lookup
in second IndexedDB database, `package-json-info:lookups`.
`withFallback` in `src/core/api/trackedLookup.ts` reads it only after live
lookup fails. Token purge clears it.

`main.js` also mirrors display settings onto `<html>`. It resolves theme to
`data-color-scheme` (`light` or `dark`; System follows OS
`prefers-color-scheme`), which picks color variables in `style.css`.
`--font-scale` / `--space-scale` multiply font sizes and paddings.

## Export

`buildExportDocument` turns rows and column keys into `ExportDocument`:
title and sections of translated headers and cell strings. Each file in
`src/core/export/exporters/` reads only that model, never rows, i18n or
Vue. Each returns `Blob` or promise of one. `EXPORTERS` in
`src/core/export/index.ts` lists formats in select order, adds their
labels. `ExportDialog` offers one option per entry. Add format with one
exporter file and one registry line.

`ExportDialog` gets rows from `fetchRowsWithColumns` in
`usePackageJsonHistory`. It returns current entry's cached rows when they
cover picked columns, else fetches them; memoized lookups send only
missing services to network. `fetchRowsWithColumns` never writes `deps`,
`devDeps` or entry cache, so tables stay unchanged.

## Report

`buildReport` in `src/core/report/buildReport.ts` turns tables, search
query and health filters into `Report`: title plus heading, paragraph,
list and table blocks of plain strings. It applies `filterRowsByName` and
`filterRowsByHealth` itself and walks `HEALTH_FILTER_SECTIONS`, so new
filter section shows up in report with one `report.definitions.<id>`
message. Definitions take numbers from `constants.ts` as message params.
`renderReportMarkdown` returns string, `renderReportPdf` returns `Blob`;
both read only `Report`. App fetches `REPORT_COLUMN_KEYS` through
`fetchRowsWithColumns`, then `ReportDialog` renders blocks and saves files.
Test in `tests/unit/core/report/buildReport.test.ts` rejects advice words
in report messages and output.

## Translations

All user-facing text lives in `src/core/i18n/locales/en.json`. Look up message
with `t("group.key")`. Second argument fills placeholders such as `{name}`:
`t("errors.dependencyNotFound", { name })`. Components return `t` from
`setup()` so templates can call it. Unit test fails when code uses literal
key missing from catalog.

## Run

Install dependencies:

```sh
npm install
```

Start dev server:

```sh
npm run dev
```

Preview production build:

```sh
npm run preview
```

## Build

Build into `dist/`:

```sh
npm run build
```

Build CLI into `dist-cli/main.js`:

```sh
npm run build:cli
```

Run built CLI on package.json:

```sh
node dist-cli/main.js package.json
```

## Test

Vitest restores spies and stubbed globals after each test (`restoreMocks`,
`unstubGlobals` in `vite.config.js`). Test files need no cleanup hooks for
them. `core` project resets core runtime before each test; core tests set
settings through `coreSettings` from `tests/helpers/core.ts`. `app` project
binds core to app settings once per file. `core` and `app` projects clear
in-memory lookup caches before each test, so test files need no
`clearPackageInfoCache` hook. `cli` project also gives each
test fresh `HOME` and `XDG_CACHE_HOME` (`tests/helpers/cliSetup.ts`), so
runs never write real `~/.cache`. Core saves lookups without awaiting;
tests wait for cache files with `vi.waitFor`.

Run unit and component tests:

```sh
npm test
```

Run unit and component tests in watch mode:

```sh
npm run test:watch
```

Bare `npx vitest` fails app tests: only npm scripts set
`NODE_OPTIONS=--no-experimental-webstorage`.

### Coverage

Report covers `src/` and goes to `tests/coverage/` (open `index.html`).
Instrumentation slows timing tests, so script sets `TEST_TIME_SCALE=10` to
stretch their wall-clock bounds.

Run unit and component tests with coverage:

```sh
npm run test:coverage
```

### End-to-end

Playwright writes failure artifacts (traces, screenshots) to untracked
`tests/results/`.

Run end-to-end tests (needs `npx playwright install chromium` once):

```sh
npm run test:e2e
```

Capture UI screenshots into tracked `screenshots/`. `README.md` shows
some of them, so rerun after UI changes:

```sh
npm run screenshots
```

## Lint and format

Type-check sources, tests and config files, then `src/core` and `src/cli`
alone without DOM types:

```sh
npm run typecheck
```

Lint:

```sh
npm run lint
```

Format all files:

```sh
npm run format
```

Check formatting without writing:

```sh
npm run format:check
```

## Deploy

`.github/workflows/ci.yml` runs on every push to `main` and every PR.
Jobs `check` and `e2e` run lint, format check, typecheck, unit tests,
both builds and e2e tests. Job `pages` starts on push to `main` only
after both pass. It deploys to GitHub Pages at custom domain
`https://package-json-info.js.org/`, so build keeps default base `/`.
Node version comes from `.nvmrc`.

### Vercel setup

Vercel Git integration builds and deploys on its own, without waiting for
CI: preview per PR, production on push to `main`.

1. In Vercel dashboard, choose Add New > Project and import this GitHub
   repository. Vercel detects Vite: build `npm run build`, output `dist`.
2. Optional: set `VITE_*` variables (see [Configuration](#configuration))
   in Vercel project settings.

### GitHub Pages setup

In GitHub Settings > Pages, set Source to "GitHub Actions" and Custom
domain to `package-json-info.js.org`. Workflow deploys ignore `CNAME`
files, so domain lives only in this setting. `cnames_active.js` in
[js-org/js.org](https://github.com/js-org/js.org) points subdomain to
`cheater900.github.io/package-json-info`. Pages build uses no `.env`, so
`VITE_*` settings keep defaults.
