import { z } from "zod";
import { t } from "../../i18n";
import type { DependencyListId, PackageInput } from "../../types";
import type { Settled } from "../async/settle";

/**
 * Input excerpt V8 appends to some JSON.parse errors (`, "abc"... is not
 * valid JSON`), whole input when short. A CLI source can be a planted
 * symlink to a secret file, and CI logs would show the excerpt.
 */
const JSON_ERROR_INPUT_EXCERPT = /, (?:\.\.\.)?".*$/s;

/** Package name -> declared version or range, as in `dependencies`. */
const DependencyMapSchema = z.record(z.string(), z.string(), {
    error: t("validation.dependencyMap"),
});

/** package.json field each dependency table lists. */
const DEPENDENCY_LIST_FIELDS = {
    deps: "dependencies",
    devDeps: "devDependencies",
} as const satisfies Record<DependencyListId, string>;

/**
 * The package.json fields this app reads. Any other field is kept as-is
 * (loose object), so the raw JSON viewer still shows the whole document.
 */
export const PackageJsonSchema = z.looseObject(
    {
        name: z.string({ error: t("validation.string") }).optional(),
        version: z.string({ error: t("validation.string") }).optional(),
        dependencies: DependencyMapSchema.optional(),
        devDependencies: DependencyMapSchema.optional(),
    },
    { error: t("validation.object") },
);

/** One line per issue, prefixed with the offending field path when there is one. */
export function formatPackageJsonError(error: z.ZodError): string {
    return error.issues
        .map((issue) => {
            const path = issue.path.join(".");
            return path ? `${path}: ${issue.message}` : issue.message;
        })
        .join("; ");
}

/** Parsed + validated package.json `text`, or the error to show for it. */
export function parsePackageJsonText(text: string): Settled<PackageJson> {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch (err) {
        const reason = (err as SyntaxError).message.replace(JSON_ERROR_INPUT_EXCERPT, "");
        const message = t("errors.invalidJson", { message: reason });
        return { ok: false, error: new Error(message) };
    }
    const result = PackageJsonSchema.safeParse(parsed);
    if (!result.success) {
        const details = formatPackageJsonError(result.error);
        return { ok: false, error: new Error(t("errors.invalidPackageJson", { details })) };
    }
    return { ok: true, value: result.data };
}

/** Name + version range of each entry of a `dependencies`-style map. */
function toPackageInputs(dependencies: DependencyMap | undefined): PackageInput[] {
    return Object.entries(dependencies ?? {}).map(([name, version]) => ({ name, version }));
}

/** Heading of the table showing dependency list `list`. */
export function dependencyListTitle(list: DependencyListId): string {
    return t(`sections.${list}`);
}

/** Title of exports and reports of `pkg`: its name, else a placeholder. */
export function packageTitle(pkg: PackageJson | null): string {
    return pkg?.name || t("export.untitled");
}

/** Name + version range of each entry `pkg` declares in dependency list `list`. */
export function dependencyInputsOf(pkg: PackageJson, list: DependencyListId): PackageInput[] {
    return toPackageInputs(pkg[DEPENDENCY_LIST_FIELDS[list]]);
}

type DependencyMap = z.infer<typeof DependencyMapSchema>;

export type PackageJson = z.infer<typeof PackageJsonSchema>;
