import { useSyncExternalStore } from 'react';
import { isNameCharacter, NAME_PART_MAX_LENGTH, tidy } from '@/lib/run-rules';

/** Who's playing on this browser. */
export type Player = {
    firstName: string;
    lastName: string;
};

const STORAGE_KEY = 'stimmt-christmas-players';

type Stored = {
    /** The player now, or null until someone has entered a name. */
    current: Player | null;
    /** Every name entered on this browser: none of them can be entered again. */
    players: Player[];
};

const EMPTY: Stored = { current: null, players: [] };

const listeners = new Set<() => void>();
let current: Stored = EMPTY;
/**
 * The last write didn't stick (storage full, or read-only): what's stored is
 * behind what was entered this visit, so it's not read again until one does.
 */
let isStoredBehind = false;
current = read();

/**
 * What's stored; with storage blocked, what was entered this visit. A name
 * that couldn't be entered now (edited by hand, or left by an older version)
 * is left out, so the game asks for a name again instead of breaking.
 */
function read(): Stored {
    if (isStoredBehind) {
        return current;
    }

    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);

        return raw ? fromStored(JSON.parse(raw)) : EMPTY;
    } catch {
        return current;
    }
}

function fromStored(value: unknown): Stored {
    if (!isRecord(value)) {
        return EMPTY;
    }

    const players = Array.isArray(value.players)
        ? value.players.map(toPlayer).filter((player) => player !== null)
        : [];
    const player = toPlayer(value.current);

    // Whoever is playing can't be entered again either.
    if (player && !isNameTaken(players, player)) {
        players.push(player);
    }

    return { current: player, players };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A stored player, tidied, if their name could be entered now; else null. */
function toPlayer(value: unknown): Player | null {
    if (
        !isRecord(value) ||
        typeof value.firstName !== 'string' ||
        typeof value.lastName !== 'string'
    ) {
        return null;
    }

    const result = checkName(value.firstName, value.lastName);

    return result.ok ? result.player : null;
}

function write(next: Stored): void {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        isStoredBehind = false;
    } catch {
        // Private window, blocked or full storage: the name lasts this visit
        // only, and later names are checked against it, not what's stored.
        isStoredBehind = true;
    }

    current = next;
    listeners.forEach((listener) => listener());
}

/** Why a name part can't be entered, in Dutch; null when it can. */
function partError(part: string, label: string): string | null {
    const characters = [...part];

    if (characters.length > NAME_PART_MAX_LENGTH) {
        return `Je ${label} is te lang: hooguit ${NAME_PART_MAX_LENGTH} tekens.`;
    }

    if (!characters.every(isNameCharacter)) {
        return `Je ${label} mag alleen letters, spaties, streepjes, apostroffen en punten bevatten.`;
    }

    if (!characters.some((character) => /\p{L}/u.test(character))) {
        return `Je ${label} moet minstens één letter hebben.`;
    }

    return null;
}

/** The name tidied, or why it can't be entered: empty, too long, or odd characters. */
function checkName(firstName: string, lastName: string): RegisterResult {
    const player = { firstName: tidy(firstName), lastName: tidy(lastName) };

    if (!player.firstName || !player.lastName) {
        return { ok: false, error: 'Vul je voornaam en achternaam in.' };
    }

    const error =
        partError(player.firstName, 'voornaam') ??
        partError(player.lastName, 'achternaam');

    return error ? { ok: false, error } : { ok: true, player };
}

/**
 * The same for every way of typing one name: "Jan  de Vries", "jan de vries",
 * "Jàn de Vries", "Ｊａｎ de Vries" and "Jan" with a zero-width space in it
 * all come out the same.
 */
function sameNameKey({ firstName, lastName }: Player): string {
    return `${tidy(firstName)} ${tidy(lastName)}`
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLocaleLowerCase('nl-NL');
}

/** Whether a name is already in the list, however it was typed. */
function isNameTaken(players: Player[], player: Player): boolean {
    const key = sameNameKey(player);

    return players.some((other) => sameNameKey(other) === key);
}

/** "Jan de Vries". */
export function fullName({ firstName, lastName }: Player): string {
    return `${firstName} ${lastName}`;
}

export type RegisterResult =
    | { ok: true; player: Player }
    | { ok: false; error: string };

/**
 * Saves a new player and plays as them from now on; refused when a part is
 * empty, longer than 40 characters or has anything but Latin letters,
 * spaces, hyphens, apostrophes and periods in it, or when the name was
 * entered on this browser before.
 */
export function registerPlayer(
    firstName: string,
    lastName: string,
): RegisterResult {
    const result = checkName(firstName, lastName);

    if (!result.ok) {
        return result;
    }

    const { player } = result;
    const stored = read();

    if (isNameTaken(stored.players, player)) {
        return { ok: false, error: 'Deze naam is al gebruikt.' };
    }

    write({ current: player, players: [...stored.players, player] });

    return { ok: true, player };
}

/**
 * Forgets every name entered on this browser, and who's playing: the next
 * player starts by entering their name. Part of wiping your progress.
 */
export function forgetPlayers(): void {
    try {
        window.localStorage.removeItem(STORAGE_KEY);
    } catch {
        // Blocked storage: nothing was kept to forget.
    }

    current = EMPTY;
    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

/** The player now, or null until a name has been entered; kept up to date. */
export function usePlayer(): Player | null {
    return useSyncExternalStore(subscribe, () => current.current);
}

/** The player now, outside React: to put their name to a time. */
export function currentPlayer(): Player | null {
    return current.current;
}
