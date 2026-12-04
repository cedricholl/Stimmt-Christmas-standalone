import { useSyncExternalStore } from 'react';

/**
 * Your fastest hunt for the elf hats in your own room, on this browser. Kept
 * apart from the office's leaderboard: it's another hunt, in another room
 * each time, and no one can check how it went.
 */

const STORAGE_KEY = 'stimmt-christmas-ar-best';
/** Faster than this (ms), no one taps eight hats: it isn't kept. */
const FASTEST_MS = 2000;
const SLOWEST_MS = 24 * 60 * 60 * 1000;

const listeners = new Set<() => void>();
let best = read();

function read(): number | null {
    try {
        const stored = Number(localStorage.getItem(STORAGE_KEY));

        return Number.isFinite(stored) && stored >= FASTEST_MS ? stored : null;
    } catch {
        return null;
    }
}

function write(next: number | null): void {
    best = next;

    try {
        if (next === null) {
            localStorage.removeItem(STORAGE_KEY);
        } else {
            localStorage.setItem(STORAGE_KEY, String(next));
        }
    } catch {
        // Private browsing: it's kept for this visit only.
    }

    listeners.forEach((listener) => listener());
}

/** Your fastest time in your own room, if you have one. */
export function arBestMs(): number | null {
    return best;
}

/**
 * Every hat found in this many milliseconds: kept if it's your fastest.
 * Says what your fastest was before.
 */
export function recordArHunt(durationMs: number): { previousBestMs: number | null } {
    const previousBestMs = best;

    if (
        Number.isFinite(durationMs) &&
        durationMs >= FASTEST_MS &&
        durationMs <= SLOWEST_MS &&
        (previousBestMs === null || durationMs < previousBestMs)
    ) {
        write(Math.round(durationMs));
    }

    return { previousBestMs };
}

/** Forgets your fastest time: with the rest of your progress. */
export function forgetArBest(): void {
    write(null);
}

/** Your fastest time in your own room, kept up to date. */
export function useArBestMs(): number | null {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);

            return () => listeners.delete(listener);
        },
        () => best,
    );
}
