import { useSyncExternalStore } from 'react';
import { forgetArBest } from '@/lib/ar-best';
import { currentPlayer, forgetPlayers, fullName } from '@/lib/player';
import {
    enterableFullName,
    isIsoMoment,
    isValidDuration,
    LEADERBOARD_SIZE,
} from '@/lib/run-rules';
import type {
    DartsReward,
    ElfHatLeaderboard,
    ElfHatReward,
    ShibaReward,
} from '@/types';

/** The darts objective: this many rounds in a row above this score. */
export const DARTS_SCORE_TO_BEAT = 26;
export const DARTS_ROUNDS_IN_A_ROW = 3;

const STORAGE_KEY = 'stimmt-christmas-game';

type Stored = {
    elfHats: boolean;
    shiba: boolean;
    darts: boolean;
    times: ElfHatLeaderboard;
};

type LeaderboardEntry = ElfHatLeaderboard[number];

export type Progress = {
    elfHatReward: ElfHatReward;
    shibaReward: ShibaReward;
    dartsReward: DartsReward;
    leaderboard: ElfHatLeaderboard;
};

const EMPTY: Stored = { elfHats: false, shiba: false, darts: false, times: [] };

const listeners = new Set<() => void>();
/** What's stored; with storage blocked, what was done this visit. */
let lastStored: Stored = EMPTY;
/**
 * The last write didn't stick (storage full, or read-only): what's stored is
 * behind what was done this visit, so it's not read again until one does.
 */
let isStoredBehind = false;
lastStored = read();
let current: Progress = toProgress(lastStored);

/**
 * What's stored, checked field by field: anything that isn't what the game
 * wrote itself (edited by hand, or left by an older version) counts as not
 * done, or is left off the leaderboard, instead of breaking the game.
 */
function read(): Stored {
    if (isStoredBehind) {
        return lastStored;
    }

    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);

        return raw ? fromStored(JSON.parse(raw)) : EMPTY;
    } catch {
        return lastStored;
    }
}

function fromStored(value: unknown): Stored {
    if (!isRecord(value)) {
        return EMPTY;
    }

    return {
        elfHats: value.elfHats === true,
        shiba: value.shiba === true,
        darts: value.darts === true,
        times: Array.isArray(value.times) ? toLeaderboard(value.times) : [],
    };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A time as the game writes it, or null for anything else. */
function toEntry(value: unknown): LeaderboardEntry | null {
    if (!isRecord(value)) {
        return null;
    }

    const { durationMs, at, name } = value;

    if (
        typeof durationMs !== 'number' ||
        !isValidDuration(durationMs) ||
        typeof at !== 'string' ||
        !isIsoMoment(at) ||
        (name !== undefined && typeof name !== 'string')
    ) {
        return null;
    }

    // A blank name shows as no name: the day it was run instead. A name no
    // one could have entered (edited in by hand) is left off the same way.
    const shownName = typeof name === 'string' ? enterableFullName(name) : null;

    return shownName ? { durationMs, at, name: shownName } : { durationMs, at };
}

/**
 * The fastest valid times, fastest first, as many as the leaderboard keeps;
 * one per moment it was run, as that's what picks a run out.
 */
function toLeaderboard(values: unknown[]): ElfHatLeaderboard {
    const seen = new Set<string>();

    return values
        .map(toEntry)
        .filter((entry) => entry !== null)
        .sort((a, b) => a.durationMs - b.durationMs)
        .filter(({ at }) => {
            if (seen.has(at)) {
                return false;
            }

            seen.add(at);

            return true;
        })
        .slice(0, LEADERBOARD_SIZE);
}

function toProgress(stored: Stored): Progress {
    return {
        elfHatReward: { isClaimed: stored.elfHats },
        shibaReward: { isClaimed: stored.shiba },
        dartsReward: {
            scoreToBeat: DARTS_SCORE_TO_BEAT,
            roundsInARow: DARTS_ROUNDS_IN_A_ROW,
            isClaimed: stored.darts,
        },
        leaderboard: stored.times,
    };
}

function write(change: (stored: Stored) => Stored): void {
    const next = fromStored(change(read()));

    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        isStoredBehind = false;
    } catch {
        // Private window, blocked or full storage: progress lasts this visit
        // only, and builds on itself rather than on what's still stored.
        isStoredBehind = true;
    }

    lastStored = next;
    current = toProgress(next);
    listeners.forEach((listener) => listener());
}

/** A run in which you found every elf hat, as it went on the leaderboard. */
export type FinishedRun = {
    durationMs: number;
    /** When it was run, as an ISO timestamp: it picks the run out on the leaderboard. */
    at: string;
    /** Who ran it: missing when no one had entered a name. */
    name?: string;
    /** Its place on the leaderboard, 1 the fastest; null when it's not fast enough to be on it. */
    rank: number | null;
    /** Your fastest time before this run, if you had one on the leaderboard. */
    previousBestMs: number | null;
};

/**
 * Every elf hat found, in this many milliseconds: ticks it off and keeps the
 * time. A time no run can take (faster than `FASTEST_RUN_MS`, slower than a
 * day, not a number) is kept off the leaderboard and ticks nothing off.
 */
export function recordHuntFinished(durationMs: number): FinishedRun {
    const { times } = read();
    const player = currentPlayer();
    const name = player ? fullName(player) : undefined;
    // Yours only: the leaderboard is everyone's who played on this browser.
    const previousBestMs =
        times.find((entry) => entry.name === name)?.durationMs ?? null;
    const at = uniqueMoment(times);

    if (!isValidDuration(durationMs)) {
        return { durationMs, at, name, rank: null, previousBestMs };
    }

    write((stored) => ({
        ...stored,
        elfHats: true,
        times: [...stored.times, { durationMs, at, name }],
    }));

    const index = current.leaderboard.findIndex((entry) => entry.at === at);

    return {
        durationMs,
        at,
        name,
        rank: index === -1 ? null : index + 1,
        previousBestMs,
    };
}

/**
 * Now, as an ISO timestamp no time on the leaderboard has: two runs finished
 * in the same millisecond would pick each other out.
 */
function uniqueMoment(times: ElfHatLeaderboard): string {
    const taken = new Set(times.map(({ at }) => at));
    let moment = Date.now();

    while (taken.has(new Date(moment).toISOString())) {
        moment += 1;
    }

    return new Date(moment).toISOString();
}

export function recordShibaFound(): void {
    write((stored) => ({ ...stored, shiba: true }));
}

export function recordDartsDone(): void {
    write((stored) => ({ ...stored, darts: true }));
}

/**
 * Starts over: every objective open again, no times, and every name entered
 * on this browser forgotten, so the next player starts by entering theirs.
 */
export function resetProgress(): void {
    write(() => EMPTY);
    forgetPlayers();
    forgetArBest();
}

/** How many objectives there are, and how many of them you've done. */
export function objectivesDone({
    elfHatReward,
    shibaReward,
    dartsReward,
}: Progress): { done: number; total: number } {
    const claimed = [elfHatReward, shibaReward, dartsReward];

    return {
        done: claimed.filter(({ isClaimed }) => isClaimed).length,
        total: claimed.length,
    };
}

/** Whether there's anything to wipe: an objective done, or a time. */
export function hasProgress(progress: Progress): boolean {
    return (
        objectivesDone(progress).done > 0 || progress.leaderboard.length > 0
    );
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

/** Your objectives and times on this browser, kept up to date. */
export function useProgress(): Progress {
    return useSyncExternalStore(subscribe, () => current);
}
