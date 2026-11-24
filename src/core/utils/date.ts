/** Epoch milliseconds of a date string; null when `value` is no string or no valid date. */
export function parseTime(value: unknown): number | null {
    const time = new Date(typeof value === "string" ? value : "").getTime();
    return Number.isNaN(time) ? null : time;
}

/** Date `months` calendar months before `date` (UTC), clamped to the target month's last day. */
export function subtractMonths(date: Date, months: number): Date {
    const result = new Date(date.getTime());
    const day = result.getUTCDate();
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() - months);
    const lastDay = new Date(
        Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
    ).getUTCDate();
    result.setUTCDate(Math.min(day, lastDay));
    return result;
}
