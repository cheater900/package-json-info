import { describe, it, expect } from "vitest";
import { slugFileBaseName } from "../../../../src/core/utils/format/fileName";

const SUFFIX = "dependencies";

describe("slugFileBaseName", () => {
    it("slugs scoped name", () => {
        expect(slugFileBaseName("@Vue/Test Utils", SUFFIX)).toBe("vue-test-utils-dependencies");
    });

    it("falls back to suffix for empty slug", () => {
        expect(slugFileBaseName("@@@", SUFFIX)).toBe("dependencies");
    });

    it("keeps 200-char slug whole, cuts 201st char", () => {
        expect(slugFileBaseName("a".repeat(200), SUFFIX)).toBe(`${"a".repeat(200)}-dependencies`);
        expect(slugFileBaseName("a".repeat(201), SUFFIX)).toBe(`${"a".repeat(200)}-dependencies`);
    });

    it("cuts long name to 200-char slug without trailing dash", () => {
        const name = `${"a".repeat(199)} ${"b".repeat(300)}`;

        expect(slugFileBaseName(name, SUFFIX)).toBe(`${"a".repeat(199)}-dependencies`);
    });

    it("collapses dash runs in linear time", () => {
        const dashes = "-".repeat(200_000);
        expect(slugFileBaseName(`${dashes}a${dashes}b${dashes}`, SUFFIX)).toBe("a-b-dependencies");
    });
});
