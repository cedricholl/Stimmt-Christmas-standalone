/** Every number the game shows goes through here, the Dutch way. */

const integer = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 });

const day = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short' });

/** 1250 → "1.250". */
export function number(value: number): string {
    return integer.format(value);
}

/**
 * A stopwatch time in milliseconds: 83400 → "1:23,4". Anything that isn't
 * a time (below zero, not a number, too big to count) shows as "--:--".
 */
export function duration(milliseconds: number): string {
    if (
        !Number.isFinite(milliseconds) ||
        milliseconds < 0 ||
        milliseconds > Number.MAX_SAFE_INTEGER
    ) {
        return '--:--';
    }

    const tenths = Math.floor(milliseconds / 100);
    const minutes = Math.floor(tenths / 600);
    const seconds = Math.floor((tenths % 600) / 10);

    return `${minutes}:${String(seconds).padStart(2, '0')},${tenths % 10}`;
}

/** An ISO timestamp as its day: "2026-11-30T…" → "30 nov."; "--" if it isn't a date. */
export function shortDate(timestamp: string): string {
    const date = new Date(timestamp);

    return Number.isNaN(date.getTime()) ? '--' : day.format(date);
}
