import { describe, it, expect } from "vitest";
import {
    isCopyleftLicense,
    isCustomLicense,
    hasLicenseWarning,
    extractLicense,
} from "../../../../src/core/utils/package/license";

describe("isCopyleftLicense", () => {
    it("flags GPL-family SPDX identifiers", () => {
        expect(isCopyleftLicense("GPL-3.0")).toBe(true);
        expect(isCopyleftLicense("GPL-3.0-or-later")).toBe(true);
        expect(isCopyleftLicense("AGPL-3.0")).toBe(true);
        expect(isCopyleftLicense("LGPL-2.1")).toBe(true);
        expect(isCopyleftLicense("MPL-2.0")).toBe(true);
    });

    it("matches case-insensitively", () => {
        expect(isCopyleftLicense("gpl-3.0")).toBe(true);
    });

    it("skips flag for permissive licenses", () => {
        expect(isCopyleftLicense("MIT")).toBe(false);
        expect(isCopyleftLicense("Apache-2.0")).toBe(false);
        expect(isCopyleftLicense("BSD-3-Clause")).toBe(false);
        expect(isCopyleftLicense("ISC")).toBe(false);
    });

    it("skips flag for missing license", () => {
        expect(isCopyleftLicense(null)).toBe(false);
        expect(isCopyleftLicense(undefined)).toBe(false);
        expect(isCopyleftLicense("")).toBe(false);
    });
});

describe("hasLicenseWarning", () => {
    it("warns on missing license", () => {
        expect(hasLicenseWarning(null)).toBe(true);
        expect(hasLicenseWarning(undefined)).toBe(true);
        expect(hasLicenseWarning("")).toBe(true);
    });

    it("warns on copyleft license", () => {
        expect(hasLicenseWarning("GPL-3.0")).toBe(true);
    });

    it("skips warning for permissive license", () => {
        expect(hasLicenseWarning("MIT")).toBe(false);
    });
});

describe("extractLicense", () => {
    it("returns null for missing value", () => {
        expect(extractLicense(undefined)).toBeNull();
    });

    it("passes through plain SPDX string", () => {
        expect(extractLicense("MIT")).toBe("MIT");
    });

    it("reads legacy { type } object shape", () => {
        expect(extractLicense({ type: "MIT" })).toBe("MIT");
    });

    it("returns null for { type } object without type", () => {
        expect(extractLicense({})).toBeNull();
    });

    it("joins license array with OR", () => {
        expect(extractLicense(["MIT", { type: "Apache-2.0" }])).toBe("MIT OR Apache-2.0");
    });

    it("returns null for array without resolvable entries", () => {
        expect(extractLicense([{}, {}])).toBeNull();
    });
});

describe("isCustomLicense", () => {
    it("flags SEE LICENSE IN and UNLICENSED", () => {
        expect(isCustomLicense("SEE LICENSE IN LICENSE.md")).toBe(true);
        expect(isCustomLicense("UNLICENSED")).toBe(true);
    });

    it("flags strings not shaped like SPDX", () => {
        expect(isCustomLicense("Custom proprietary license")).toBe(true);
        expect(isCustomLicense("MIT/Apache")).toBe(true);
    });

    it("skips SPDX ids and expressions", () => {
        expect(isCustomLicense("MIT")).toBe(false);
        expect(isCustomLicense("Apache-2.0")).toBe(false);
        expect(isCustomLicense("(MIT OR Apache-2.0)")).toBe(false);
        expect(isCustomLicense("GPL-2.0 WITH Classpath-exception-2.0")).toBe(false);
        expect(isCustomLicense("MIT AND (ISC OR BSD-3-Clause)")).toBe(false);
    });

    it("trims surrounding whitespace", () => {
        expect(isCustomLicense("  MIT  ")).toBe(false);
        expect(isCustomLicense(" UNLICENSED ")).toBe(true);
        expect(isCustomLicense(" SEE LICENSE IN LICENSE.md")).toBe(true);
    });

    it("skips joined license arrays", () => {
        expect(isCustomLicense(extractLicense(["MIT", { type: "ISC" }]))).toBe(false);
    });

    it("skips missing license", () => {
        expect(isCustomLicense(null)).toBe(false);
        expect(isCustomLicense("")).toBe(false);
    });
});
