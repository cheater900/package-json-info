import { describe, it, expect, vi } from "vitest";
import { loadTablesWithRows } from "../../../../src/app/utils/tableRows";
import type { DependencyListId } from "../../../../src/core/types";
import { fullDependency } from "../../../fixtures/dependencies";

describe("loadTablesWithRows", () => {
    const tables = [
        { id: "deps" as DependencyListId, title: "Deps" },
        { id: "devDeps" as DependencyListId, title: "Dev Deps" },
    ];
    const columns = new Set(["license"]);

    it("pairs each table with its rows + passes columns", async () => {
        const loadRows = vi.fn(async (list: DependencyListId) =>
            list === "deps" ? [fullDependency] : [],
        );

        expect(await loadTablesWithRows(tables, columns, loadRows)).toEqual([
            { id: "deps", title: "Deps", dependencies: [fullDependency] },
            { id: "devDeps", title: "Dev Deps", dependencies: [] },
        ]);
        expect(loadRows).toHaveBeenCalledWith("devDeps", columns);
    });

    it("returns null when any list is stale", async () => {
        const loadRows = async (list: DependencyListId) =>
            list === "deps" ? [fullDependency] : null;

        expect(await loadTablesWithRows(tables, columns, loadRows)).toBeNull();
    });
});
