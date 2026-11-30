import { describe, it, expect } from "vitest";
import {
    hrefWithInputUrlParam,
    readInputUrlParam,
} from "../../../../src/app/utils/pageUrl/urlInputSync";

describe("readInputUrlParam", () => {
    it("reads and decodes inputUrl param", () => {
        expect(readInputUrlParam("?inputUrl=https%3A%2F%2Fexample.com%2Fpackage.json")).toBe(
            "https://example.com/package.json",
        );
    });

    it("returns empty string without param", () => {
        expect(readInputUrlParam("")).toBe("");
        expect(readInputUrlParam("?other=1")).toBe("");
    });

    it("ignores other query params", () => {
        expect(readInputUrlParam("?foo=bar&inputUrl=https://example.com&baz=qux")).toBe(
            "https://example.com",
        );
    });
});

describe("hrefWithInputUrlParam", () => {
    it.each([
        [
            "https://h.example/",
            "https://a.example",
            "https://h.example/?inputUrl=https%3A%2F%2Fa.example",
        ],
        [
            "https://h.example/?inputUrl=old",
            "https://a.example",
            "https://h.example/?inputUrl=https%3A%2F%2Fa.example",
        ],
        ["https://h.example/?inputUrl=x", "", "https://h.example/"],
        ["https://h.example/", "", "https://h.example/"],
        ["https://h.example/?foo=bar&inputUrl=x", "", "https://h.example/?foo=bar"],
    ])("turns %s with %j into %s", (href, value, expected) => {
        expect(hrefWithInputUrlParam(href, value)).toBe(expected);
    });

    it("keeps path, other params, hash", () => {
        expect(
            hrefWithInputUrlParam("https://h.example/app/?foo=bar#top", "https://a.example"),
        ).toBe("https://h.example/app/?foo=bar&inputUrl=https%3A%2F%2Fa.example#top");
    });

    it("drops query for empty value", () => {
        expect(hrefWithInputUrlParam("https://h.example/app/?inputUrl=x#top", "")).toBe(
            "https://h.example/app/#top",
        );
    });

    it("stays on same origin under path starting with //", () => {
        const href = hrefWithInputUrlParam("https://h.example//app/", "https://a.example");

        expect(href).toBe("https://h.example//app/?inputUrl=https%3A%2F%2Fa.example");
        expect(new URL(href).origin).toBe("https://h.example");
    });
});
