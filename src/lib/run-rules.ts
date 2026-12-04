/**
 * What counts as a name and a time on the leaderboard. Plain functions, with
 * nothing of the browser in them: the game checks with them what it keeps,
 * and the leaderboard server (`server/index.ts`) checks with the same ones
 * what it's sent.
 */

/** How long a first or last name can be, in characters, once tidied. */
export const NAME_PART_MAX_LENGTH = 40;

/**
 * Characters you can't see, or that turn the text around: zero-width
 * spaces and joiners, direction overrides, control characters and the like.
 */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/** How many of the fastest runs a leaderboard shows. */
export const LEADERBOARD_SIZE = 10;

/**
 * The fastest a run can be: eight hats, one behind the secret passage you
 * need the phone for, can't be found in less. Anything quicker was made up.
 */
const FASTEST_RUN_MS = 5_000;
/** The slowest run kept: a day of hunting, paused time not counted. */
const SLOWEST_RUN_MS = 24 * 60 * 60 * 1000;

/**
 * A name part the way it's kept: compatibility forms folded into the plain
 * letters ("Ｊａｎ" is "Jan"), invisible characters taken out, curly
 * apostrophes and hyphens made plain, trimmed, and runs of spaces turned
 * into one.
 */
export function tidy(part: string): string {
    return part
        .normalize('NFKC')
        .replace(/\s+/g, ' ')
        .replace(INVISIBLE, '')
        .replace(/[‘’ʼ]/g, "'")
        .replace(/‐/g, '-')
        .trim()
        .replace(/ {2,}/g, ' ');
}

/**
 * Whether a character can be in a name: a Latin letter, with or without
 * accents (so "é", "ñ", "ø" and "ễ", but not the Cyrillic "а" that looks
 * just like an "a"), a space, a hyphen, an apostrophe or a period.
 */
export function isNameCharacter(character: string): boolean {
    if (" -'.".includes(character)) {
        return true;
    }

    const code = character.codePointAt(0) ?? 0;
    const isLatin =
        code < 0x80 ||
        // Latin-1 Supplement, Latin Extended-A and -B, without the click
        // letters that look like "|" and "!".
        (code >= 0xc0 && code <= 0x24f && (code < 0x1c0 || code > 0x1c3)) ||
        // Latin Extended Additional: Vietnamese, Welsh and others.
        (code >= 0x1e00 && code <= 0x1eff);

    return isLatin && /^\p{L}$/u.test(character);
}

/**
 * A full name as the leaderboard keeps it ("Jan de Vries"), tidied, if it
 * could have been entered; null if not. Read back from storage, where it can
 * have been edited by hand, it's held to the same rules as when it was typed.
 */
export function enterableFullName(name: string): string | null {
    const tidied = tidy(name);
    const characters = [...tidied];

    return tidied.includes(' ') &&
        characters.length <= NAME_PART_MAX_LENGTH * 2 + 1 &&
        characters.every(isNameCharacter) &&
        characters.some((character) => /\p{L}/u.test(character))
        ? tidied
        : null;
}

/** A plain object, as `JSON.parse` makes one: not null, not an array. */
export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A time a run can really take: a whole number of milliseconds, no faster
 * than a run can go and no slower than a day.
 */
export function isValidDuration(durationMs: number): boolean {
    return (
        Number.isInteger(durationMs) &&
        durationMs >= FASTEST_RUN_MS &&
        durationMs <= SLOWEST_RUN_MS
    );
}

/**
 * A moment exactly as the game writes it (`toISOString`), so one moment is
 * only ever written one way, and picks out one run.
 */
export function isIsoMoment(at: string): boolean {
    return (
        Number.isFinite(Date.parse(at)) && new Date(at).toISOString() === at
    );
}
