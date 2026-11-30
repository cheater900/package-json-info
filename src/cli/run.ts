import { open, writeFile } from "node:fs/promises";
import { constants, createReadStream, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { Readable } from "node:stream";
import { bindCore } from "./coreBinding";
import {
    EXIT_BAD_ARGUMENTS,
    EXIT_LOAD_FAILURE,
    EXIT_OK,
    REPORT_KIND_MARKDOWN,
    REPORT_KIND_PDF,
} from "./constants";
import { USAGE, parseOptions } from "./options";
import type { CliOptions } from "./options";
import { fetchPackagesInfo } from "../core/api/npmPackage";
import { fetchDependencySource, fetchUrlSource } from "../core/api/packageJsonSource";
import type { LoadedSource } from "../core/api/packageJsonSource";
import { buildExportDocument, exportFileBaseName } from "../core/export/buildExportDocument";
import { markdownExporter } from "../core/export/exporters/markdown";
import { PACKAGE_JSON_FILE } from "../core/constants";
import { t } from "../core/i18n";
import { REPORT_COLUMN_KEYS, buildReport, reportFileBaseName } from "../core/report/buildReport";
import { renderReportMarkdown } from "../core/report/renderMarkdown";
import { renderReportPdf } from "../core/report/renderPdf";
import type { DependencyListId, DependencyTable } from "../core/types";
import { splitNameAndRange } from "../core/utils/package/npmSpec";
import { readSourceStreamText } from "../core/utils/bytes";
import {
    dependencyInputsOf,
    dependencyListTitle,
    packageTitle,
    parsePackageJsonText,
} from "../core/utils/package/packageJson";
import type { PackageJson } from "../core/utils/package/packageJson";
import { settle } from "../core/utils/async/settle";
import { DEFAULT_COLUMN_ORDER, DEFAULT_VISIBLE_COLUMNS } from "../core/utils/tableColumns";
import { isHttpUrl } from "../core/utils/url";

/** Output streams; injectable so tests capture what the CLI prints. */
type CliIo = {
    stdout: (text: string) => void;
    stderr: (text: string) => void;
};

/** Text to print on stdout and stderr. */
type CliOutput = { stdout: string; stderr: string };

const USAGE_HINT = `${t("cli.usageHint")}\n`;

/**
 * C0 + DEL + C1 control chars but tab and newline, plus bidi controls (ALM,
 * LRM, RLM, embeddings, overrides, isolates). Registry and package.json text
 * is untrusted; raw, its escape sequences could rewrite the terminal (hide
 * lines, set clipboard via OSC 52, spoof links) and its bidi controls could
 * reorder what a line shows (Trojan Source). RTL letters stay.
 */
const TERMINAL_CONTROL_CHARS =
    // oxlint-disable-next-line no-control-regex
    /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

const COLUMN_KEYS = DEFAULT_COLUMN_ORDER.filter((key) => DEFAULT_VISIBLE_COLUMNS.has(key));

/**
 * True when `name` can only mean a file path: npm names never start with
 * "." or "/" and hold "/" only after an "@scope". A mistyped path then
 * reports a missing file instead of a missing npm package.
 */
function isPathLike(name: string): boolean {
    const hasUnscopedSlash = name.includes("/") && !name.startsWith("@");
    return name.startsWith(".") || isAbsolute(name) || hasUnscopedSlash || name.includes("\\");
}

/** Reads `text` from `load`; a null source becomes an error naming what was not found. */
async function textOf(load: Promise<LoadedSource | null>, notFoundMessage: string) {
    const source = await load;
    if (source == null) {
        throw new Error(notFoundMessage);
    }
    return source.text;
}

/**
 * Text of `stream`, capped and BOM-free like a fetched source (see
 * readSourceStreamText). The cast bridges `node:stream/web` and DOM stream
 * types, which differ only in typing: root tsconfig checks the CLI with DOM lib.
 */
function readStreamText(stream: Readable): Promise<string> {
    return readSourceStreamText(Readable.toWeb(stream) as ReadableStream<Uint8Array>);
}

/**
 * Text of `path` when it is a regular file. A directory's package.json comes
 * from the repo, which can plant it as FIFO or as symlink to /dev/tty or
 * /dev/stdin: reading would block forever, past any fetch timeout.
 * O_NONBLOCK lets open return for a FIFO without writer, so fstat can refuse
 * it; regular files ignore the flag. Checking the open fd leaves no
 * stat-then-open race.
 */
async function readRegularTextFile(path: string): Promise<string> {
    const file = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    if (!(await file.stat()).isFile()) {
        await file.close();
        throw new Error(t("cli.notRegularFile", { path }));
    }
    return readStreamText(file.createReadStream());
}

/**
 * Existing dir -> its package.json, other existing path -> file, http(s) URL
 * -> URL, missing path-like source -> file error, anything else -> npm
 * spec. An existing path never falls through to the npm spec: `my-app/`
 * would load an unrelated registry package of that name, and a pipe
 * (`/dev/stdin`, `<(cat package.json)`) is no regular file.
 * Only a path the user names may be a pipe or device.
 */
function readSource(source: string): Promise<string> {
    const stats = statSync(source, { throwIfNoEntry: false });
    if (stats?.isDirectory()) {
        return readRegularTextFile(join(source, PACKAGE_JSON_FILE));
    }
    if (stats) {
        return readStreamText(createReadStream(source));
    }
    if (isHttpUrl(source)) {
        return textOf(fetchUrlSource(source), t("errors.urlNotFound"));
    }
    const { name, range } = splitNameAndRange(source) ?? { name: source, range: "" };
    if (isPathLike(name)) {
        throw new Error(t("cli.fileNotFound", { path: source }));
    }
    return textOf(
        fetchDependencySource({ name, version: range }),
        t("errors.dependencyNotFound", { name }),
    );
}

/** One table per dependency list, fetched one list at a time to honor fetchConcurrency. */
async function fetchTables(
    pkg: PackageJson,
    options: CliOptions,
    visibleColumns: ReadonlySet<string>,
): Promise<DependencyTable[]> {
    const listIds: DependencyListId[] = options.includeDev ? ["deps", "devDeps"] : ["deps"];
    const tables: DependencyTable[] = [];
    for (const id of listIds) {
        const rows = await fetchPackagesInfo(dependencyInputsOf(pkg, id), {
            rootPackage: pkg.name ?? null,
            visibleColumns,
        });

        // Null only once `isCancelled` stops a fetch; none is passed.
        tables.push({ id, title: dependencyListTitle(id), dependencies: rows! });
    }
    return tables;
}

/**
 * "w" that refuses a symlink as last path part. The default name derives from
 * the untrusted package name, so a hostile repo can plant a symlink under it
 * in the working directory (`app-dependencies.csv -> ~/.ssh/authorized_keys`).
 * O_NONBLOCK makes a FIFO planted there fail with ENXIO instead of blocking
 * forever for a reader; regular files ignore it. Windows lacks both flags;
 * there 0 keeps plain "w".
 */
const WRITE_NO_FOLLOW_FLAGS =
    constants.O_WRONLY |
    constants.O_CREAT |
    constants.O_TRUNC |
    (constants.O_NOFOLLOW ?? 0) |
    (constants.O_NONBLOCK ?? 0);

/**
 * Writes `blob` to `output`, or to `defaultName` in the working directory;
 * returns the path. Only `output`, chosen by the user, may be a symlink.
 */
async function writeOutput(blob: Blob, output: string | undefined, defaultName: string) {
    const data = Buffer.from(await blob.arrayBuffer());
    if (output !== undefined) {
        await writeFile(output, data);
        return output;
    }
    await writeFile(defaultName, data, { flag: WRITE_NO_FOLLOW_FLAGS });
    return defaultName;
}

/** `text` for stdout, nothing for stderr. */
function printed(text: string): CliOutput {
    return { stdout: text, stderr: "" };
}

/** Writes `blob` (see writeOutput); the written path goes to stderr. */
async function writtenFile(
    blob: Blob,
    output: string | undefined,
    defaultName: string,
): Promise<CliOutput> {
    const path = await writeOutput(blob, output, defaultName);
    return { stdout: "", stderr: `${path}\n` };
}

/** Report of `pkg`: Markdown on stdout, or a PDF file. */
async function executeReport(pkg: PackageJson, options: CliOptions): Promise<CliOutput> {
    const title = packageTitle(pkg);
    const tables = await fetchTables(pkg, options, new Set(REPORT_COLUMN_KEYS));
    const report = buildReport({ title, tables, searchQuery: "", healthFilters: {} }, new Date());
    if (options.report === REPORT_KIND_MARKDOWN) {
        return printed(renderReportMarkdown(report));
    }
    return writtenFile(
        renderReportPdf(report),
        options.output,
        `${reportFileBaseName(title)}.${REPORT_KIND_PDF}`,
    );
}

/** Default columns of `pkg`'s tables: Markdown on stdout, or a file in the chosen format. */
async function executeExport(pkg: PackageJson, options: CliOptions): Promise<CliOutput> {
    const title = packageTitle(pkg);
    const tables = await fetchTables(pkg, options, DEFAULT_VISIBLE_COLUMNS);
    const document = buildExportDocument(title, tables, COLUMN_KEYS);
    const { exporter } = options;
    if (exporter === undefined) {
        return printed(await (await markdownExporter.render(document)).text());
    }
    return writtenFile(
        await exporter.render(document),
        options.output,
        `${exportFileBaseName(title)}.${exporter.extension}`,
    );
}

/** Performs the requested action; resolves to what to print on stdout and stderr. */
async function execute(options: CliOptions): Promise<CliOutput> {
    const parsed = parsePackageJsonText(await readSource(options.source));
    if (!parsed.ok) {
        throw parsed.error;
    }
    return options.report === undefined
        ? executeExport(parsed.value, options)
        : executeReport(parsed.value, options);
}

/** `io` printing text without terminal control chars. */
function terminalSafeIo(io: CliIo): CliIo {
    return {
        stdout: (text) => io.stdout(text.replace(TERMINAL_CONTROL_CHARS, "")),
        stderr: (text) => io.stderr(text.replace(TERMINAL_CONTROL_CHARS, "")),
    };
}

/** Runs the CLI on `argv` (arguments after the script path); resolves to the exit code. */
export async function run(
    argv: string[],
    rawIo: CliIo,
    env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
    const io = terminalSafeIo(rawIo);
    const options = parseOptions(argv);
    if (options === null) {
        io.stdout(USAGE);
        return EXIT_OK;
    }
    if (typeof options === "string") {
        io.stderr(`${options}\n${USAGE_HINT}`);
        return EXIT_BAD_ARGUMENTS;
    }
    const bound = bindCore(options, env);
    if (typeof bound === "string") {
        io.stderr(`${bound}\n${USAGE_HINT}`);
        return EXIT_BAD_ARGUMENTS;
    }
    const output = await settle(() => execute(options));
    if (!output.ok) {
        io.stderr(`${output.error.message}\n`);
        return EXIT_LOAD_FAILURE;
    }
    io.stdout(output.value.stdout);
    io.stderr(output.value.stderr);
    return EXIT_OK;
}
