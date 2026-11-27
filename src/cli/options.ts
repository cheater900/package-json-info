import { parseArgs } from "node:util";
import {
    ENV_FETCH_CONCURRENCY,
    ENV_FETCH_TIMEOUT_MS,
    ENV_GITHUB_TOKEN,
    ENV_PROXY_URL,
} from "./coreBinding";
import type { CoreSettingsInput } from "./coreBinding";
import { CACHE_DIR_NAME, ENV_CACHE_HOME } from "./fileLookupStore";
import { EXPORTERS } from "../core/export";
import type { Exporter } from "../core/export/types";
import { t } from "../core/i18n";

/** Parsed command line. */
export type CliOptions = CoreSettingsInput & {
    source: string;
    includeDev: boolean;
    /** Export to a file instead of printing. */
    exporter?: Exporter;
    /** Report kind. */
    report?: string;
    /** Target file of `exporter` or a pdf `report`. */
    output?: string;
};

type OutputOptions = Pick<CliOptions, "exporter" | "report" | "output">;

const ARGS_CONFIG = {
    allowPositionals: true,
    allowNegative: true,
    options: {
        dev: { type: "boolean", default: true },
        format: { type: "string" },
        report: { type: "string" },
        output: { type: "string" },
        "proxy-url": { type: "string" },
        timeout: { type: "string" },
        concurrency: { type: "string" },
        cache: { type: "boolean", default: true },
        help: { type: "boolean", short: "h", default: false },
    },
} as const;

const EXPORTER_IDS = EXPORTERS.map((exporter) => exporter.id).join(", ");
export const REPORT_KIND_MARKDOWN = "md";
const REPORT_KIND_PDF = "pdf";
const REPORT_KINDS = [REPORT_KIND_MARKDOWN, REPORT_KIND_PDF];

export const USAGE = t("cli.usage", {
    formats: EXPORTER_IDS,
    envProxyUrl: ENV_PROXY_URL,
    envFetchTimeoutMs: ENV_FETCH_TIMEOUT_MS,
    envFetchConcurrency: ENV_FETCH_CONCURRENCY,
    envGithubToken: ENV_GITHUB_TOKEN,
    envCacheHome: ENV_CACHE_HOME,
    cacheDirName: CACHE_DIR_NAME,
});

/** Options, or the message why the arguments are invalid; null for --help. */
export function parseOptions(argv: string[]): CliOptions | string | null {
    let parsed: ReturnType<typeof parseArgs<typeof ARGS_CONFIG>>;
    try {
        parsed = parseArgs({ ...ARGS_CONFIG, args: argv });
    } catch (error) {
        // parseArgs throws on unknown flags; its message names the flag.
        return (error as Error).message;
    }
    if (parsed.values.help) {
        return null;
    }
    if (parsed.positionals.length !== 1) {
        return t("cli.sourceCount");
    }
    const { format, report, output, dev } = parsed.values;
    const outputOptions = parseOutputOptions(format, report, output);
    if (typeof outputOptions === "string") {
        return outputOptions;
    }
    return {
        source: parsed.positionals[0],
        includeDev: dev,
        ...outputOptions,
        proxyUrl: parsed.values["proxy-url"],
        timeout: parsed.values.timeout,
        concurrency: parsed.values.concurrency,
        cache: parsed.values.cache,
    };
}

/** Export options, or the message why the export flags conflict or hold an unknown value. */
function parseOutputOptions(
    format: string | undefined,
    report: string | undefined,
    output: string | undefined,
): OutputOptions | string {
    if (format !== undefined && report !== undefined) {
        return t("cli.formatWithReport");
    }
    const exporter = EXPORTERS.find((candidate) => candidate.id === format);
    if (format !== undefined && exporter === undefined) {
        return t("cli.unknownFormat", { format, formats: EXPORTER_IDS });
    }
    if (report !== undefined && !REPORT_KINDS.includes(report)) {
        return t("cli.unknownReport", { report, reports: REPORT_KINDS.join(", ") });
    }
    const writesFile = exporter !== undefined || report === REPORT_KIND_PDF;
    if (output !== undefined && !writesFile) {
        return t("cli.outputWithoutFile");
    }
    return { exporter, report, output };
}
