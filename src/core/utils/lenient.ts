import type { z } from "zod";

/**
 * API answers and registry documents come from outside. A field of the
 * wrong type reads as missing, so one bad value can't fail the whole row
 * or show as odd cell text.
 */
export function lenient<T extends z.ZodType>(schema: T) {
    return schema.optional().catch(undefined);
}
