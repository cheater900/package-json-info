import { TOGGLEABLE_COLUMNS } from "../../src/core/utils/tableColumns";

/** Keys of every toggleable column, in default order. */
export const COLUMN_KEYS: readonly string[] = TOGGLEABLE_COLUMNS.map((c) => c.key);

/** Every toggleable column key except the given ones. */
export function columnKeysExcept(...excluded: string[]): string[] {
    return COLUMN_KEYS.filter((key) => !excluded.includes(key));
}
