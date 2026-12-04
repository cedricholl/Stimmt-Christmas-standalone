import { useEffect, useState } from 'react';
import type { FinishedRun } from '@/lib/progress';
import {
    enterableFullName,
    isIsoMoment,
    isRecord,
    isValidDuration,
    LEADERBOARD_SIZE,
} from '@/lib/run-rules';
import type { ElfHatLeaderboard } from '@/types';

/*
 * The leaderboard everyone on the network shares, kept by the server in
 * `server/index.ts`, which serves the game too. Where there's no such server
 * (the game hosted as plain files, or offline), the game goes on with this
 * browser's leaderboard, and a run not yet sent goes along with a later one.
 */

/** Runs finished but not yet on the shared leaderboard. */
const UNSENT_KEY = 'stimmt-christmas-unsent-runs';
/** Kept for at most this many runs: the oldest give way. */
const MOST_UNSENT = 50;
/** Longer than this, and the server counts as not there. */
const TIMEOUT_MS = 5000;
/** A run's id, as the server takes it: 16 random bytes, as hex. */
const RUN_ID = /^[0-9a-f]{32}$/;

/** A run as it's sent. */
type SharedRun = {
    id: string;
    durationMs: number;
    at: string;
    name?: string;
};

export type SharedLeaderboard =
    | { status: 'loading' }
    | { status: 'shared'; leaderboard: ElfHatLeaderboard }
    | { status: 'unavailable' };

/** Where a run just sent stands on the shared leaderboard. */
type SharedPlace = Pick<FinishedRun, 'rank' | 'previousBestMs'>;

/** The server answered, but not with a yes. */
class Refused extends Error {
    status: number;

    constructor(status: number) {
        super(`The leaderboard server answered ${status}.`);
        this.status = status;
    }
}

/**
 * Asks the server, next to the game (`api/` from the page, wherever it's
 * served from): its answer as JSON, or an error when it can't be reached,
 * says no (`Refused`) or answers with something that isn't JSON (a host
 * without the server, answering with the game's start page).
 */
async function ask(
    path: string,
    { signal, ...init }: RequestInit = {},
): Promise<unknown> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
    signal?.addEventListener('abort', () => controller.abort());

    try {
        const response = await fetch(`api/${path}`, {
            ...init,
            cache: 'no-store',
            signal: controller.signal,
        });

        if (!response.ok) {
            throw new Refused(response.status);
        }

        return await response.json();
    } finally {
        window.clearTimeout(timer);
    }
}

/** A run on the shared leaderboard, as the game would show it; else null. */
function toEntry(value: unknown): ElfHatLeaderboard[number] | null {
    if (!isRecord(value)) {
        return null;
    }

    const { id, durationMs, at, name } = value;

    if (
        typeof id !== 'string' ||
        typeof durationMs !== 'number' ||
        !isValidDuration(durationMs) ||
        typeof at !== 'string' ||
        !isIsoMoment(at)
    ) {
        return null;
    }

    if (name === undefined) {
        return { id, durationMs, at };
    }

    const shownName = typeof name === 'string' ? enterableFullName(name) : null;

    return shownName ? { id, durationMs, at, name: shownName } : null;
}

/** The leaderboard in an answer, if it's all as the server writes it. */
function toLeaderboard(value: unknown): ElfHatLeaderboard | null {
    if (!isRecord(value) || !Array.isArray(value.leaderboard)) {
        return null;
    }

    const entries = value.leaderboard.slice(0, LEADERBOARD_SIZE).map(toEntry);

    return entries.every((entry) => entry !== null) ? entries : null;
}

/** A run's place in an answer, if it's as the server writes it. */
function toPlace(value: unknown): SharedPlace | null {
    if (!isRecord(value)) {
        return null;
    }

    const { rank, previousBestMs } = value;

    return isRank(rank) && isTimeOrNone(previousBestMs)
        ? { rank, previousBestMs }
        : null;
}

/** A place on the leaderboard, 1 the fastest, or none. */
function isRank(value: unknown): value is number | null {
    return (
        value === null ||
        (typeof value === 'number' &&
            Number.isInteger(value) &&
            value >= 1 &&
            value <= LEADERBOARD_SIZE)
    );
}

function isTimeOrNone(value: unknown): value is number | null {
    return (
        value === null || (typeof value === 'number' && isValidDuration(value))
    );
}

function isSharedRun(value: unknown): value is SharedRun {
    return (
        isRecord(value) &&
        typeof value.id === 'string' &&
        RUN_ID.test(value.id) &&
        typeof value.durationMs === 'number' &&
        isValidDuration(value.durationMs) &&
        typeof value.at === 'string' &&
        isIsoMoment(value.at) &&
        (value.name === undefined ||
            (typeof value.name === 'string' &&
                enterableFullName(value.name) !== null))
    );
}

/** The runs not yet sent; anything else stored there is left out. */
function readUnsent(): SharedRun[] {
    try {
        const raw = window.localStorage.getItem(UNSENT_KEY);
        const value: unknown = raw ? JSON.parse(raw) : [];

        return Array.isArray(value) ? value.filter(isSharedRun) : [];
    } catch {
        return [];
    }
}

function writeUnsent(runs: SharedRun[]): void {
    try {
        if (runs.length === 0) {
            window.localStorage.removeItem(UNSENT_KEY);
        } else {
            window.localStorage.setItem(
                UNSENT_KEY,
                JSON.stringify(runs.slice(-MOST_UNSENT)),
            );
        }
    } catch {
        // Blocked or full storage: a run that can't be sent now is lost.
    }
}

function forgetUnsent(id: string): void {
    writeUnsent(readUnsent().filter((run) => run.id !== id));
}

/**
 * Sends the runs not yet sent, oldest first, and answers with what the
 * server said of each, by id. It stops at the first that doesn't get
 * through: the server isn't there, and the rest wait for next time. A run
 * the server turns down as not a run is never sent again.
 *
 * Sending one twice (from two screens at once) is harmless: the server keeps
 * a run once, by its id.
 */
async function sendUnsent(): Promise<Map<string, unknown>> {
    const answers = new Map<string, unknown>();

    for (const run of readUnsent()) {
        try {
            answers.set(
                run.id,
                await ask('runs', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(run),
                }),
            );
            forgetUnsent(run.id);
        } catch (error) {
            if (error instanceof Refused && error.status === 400) {
                forgetUnsent(run.id);
                continue;
            }

            break;
        }
    }

    return answers;
}

/** 16 random bytes as hex: no two runs anywhere get the same. */
function newRunId(): string {
    // Not `crypto.randomUUID`: that needs HTTPS, and on the office network
    // the game may well be opened over plain HTTP.
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, '0'),
    ).join('');
}

/**
 * Sends a finished run to the shared leaderboard, and answers with where it
 * stands there; null when the server can't be reached, or the run can't be
 * on a leaderboard. It's kept first, so if the server can't be reached, or
 * the page is closed before it answers, it's sent along with a later run.
 */
export async function shareRun(run: FinishedRun): Promise<SharedPlace | null> {
    if (!isValidDuration(run.durationMs)) {
        return null;
    }

    const shared: SharedRun = {
        id: newRunId(),
        durationMs: run.durationMs,
        at: run.at,
        ...(run.name ? { name: run.name } : {}),
    };
    writeUnsent([...readUnsent(), shared]);

    try {
        return toPlace((await sendUnsent()).get(shared.id));
    } catch {
        return null;
    }
}

/**
 * The shared leaderboard, fetched once when shown, with any runs not yet
 * sent sent first so they're on it; `unavailable` where there's no server.
 */
export function useSharedLeaderboard(): SharedLeaderboard {
    const [board, setBoard] = useState<SharedLeaderboard>({
        status: 'loading',
    });

    useEffect(() => {
        const showing = new AbortController();

        sendUnsent()
            .then(() => ask('leaderboard', { signal: showing.signal }))
            .then(toLeaderboard)
            .then((leaderboard) => {
                setBoard(
                    leaderboard
                        ? { status: 'shared', leaderboard }
                        : { status: 'unavailable' },
                );
            })
            .catch(() => {
                if (!showing.signal.aborted) {
                    setBoard({ status: 'unavailable' });
                }
            });

        return () => showing.abort();
    }, []);

    return board;
}
