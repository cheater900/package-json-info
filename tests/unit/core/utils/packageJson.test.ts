import { describe, it, expect } from "vitest";
import {
    PackageJsonSchema,
    dependencyInputsOf,
    formatPackageJsonError,
    parsePackageJsonText,
} from "../../../../src/core/utils/package/packageJson";

function errorFor(value: unknown): string {
    const result = PackageJsonSchema.safeParse(value);
    if (result.success) {
        throw new Error("expected validation failure");
    }
    return formatPackageJsonError(result.error);
}

describe("PackageJsonSchema", () => {
    it("accepts empty object", () => {
        expect(PackageJsonSchema.safeParse({}).success).toBe(true);
    });

    it("keeps unknown fields", () => {
        const pkg = { name: "demo", scripts: { test: "vitest" } };
        expect(PackageJsonSchema.parse(pkg)).toEqual(pkg);
    });

    it("rejects non-object JSON", () => {
        expect(errorFor([])).toBe("expected a JSON object");
        expect(errorFor(null)).toBe("expected a JSON object");
    });

    it("rejects non-object dependencies", () => {
        expect(errorFor({ dependencies: ["left-pad"] })).toBe(
            "dependencies: expected an object mapping package names to version strings",
        );
    });

    it("rejects non-string version with field path", () => {
        expect(errorFor({ devDependencies: { vitest: 4 } })).toMatch(/^devDependencies\.vitest: /);
    });

    it("rejects non-string name", () => {
        expect(errorFor({ name: 42 })).toBe("name: expected a string");
    });

    it("joins several issues", () => {
        expect(errorFor({ name: 1, version: 2 })).toBe(
            "name: expected a string; version: expected a string",
        );
    });
});

describe("parsePackageJsonText", () => {
    it("returns validated package.json", () => {
        expect(parsePackageJsonText('{"name":"app"}')).toEqual({
            ok: true,
            value: { name: "app" },
        });
    });

    it("returns invalid JSON error", () => {
        const result = parsePackageJsonText("{not json");

        expect(result.ok).toBe(false);
        expect(!result.ok && result.error.message).toMatch(/^That's not valid JSON: /);
    });

    it.each([
        ["short input", "ghp_secret", "Unexpected token 'g'"],
        ["long input", `ghp_${"s".repeat(40)}`, "Unexpected token 'g'"],
        ["mid-input token", `[${"1,".repeat(20)} ghp_${"s".repeat(40)}]`, "Unexpected token 'g'"],
        [
            "position message",
            '{"a":1, ghp_secret}',
            "Expected double-quoted property name in JSON at position 8 (line 1 column 9)",
        ],
    ])("hides input excerpt from invalid JSON error for %s", (_kind, text, reason) => {
        const result = parsePackageJsonText(text);

        expect(!result.ok && result.error.message).toBe(`That's not valid JSON: ${reason}`);
    });

    it("returns schema error with field path", () => {
        const result = parsePackageJsonText('{"dependencies":["left-pad"]}');

        expect(result.ok).toBe(false);
        expect(!result.ok && result.error.message).toMatch(
            /^Invalid package\.json: dependencies: /,
        );
    });
});

describe("dependencyInputsOf", () => {
    const pkg = { dependencies: { a: "^1.0.0", b: "2.0.0" }, devDependencies: { c: "3.0.0" } };

    it("maps deps entries to name + version", () => {
        expect(dependencyInputsOf(pkg, "deps")).toEqual([
            { name: "a", version: "^1.0.0" },
            { name: "b", version: "2.0.0" },
        ]);
    });

    it("reads devDeps from devDependencies", () => {
        expect(dependencyInputsOf(pkg, "devDeps")).toEqual([{ name: "c", version: "3.0.0" }]);
    });

    it("returns empty list for missing field", () => {
        expect(dependencyInputsOf({}, "devDeps")).toEqual([]);
    });
});
