/**
 * The shared leaderboard: one SQLite file that every device on the network
 * sends its finished runs to. It serves the built game (`dist/`) too, so the
 * game and its leaderboard come from one address, which the game's content
 * security policy (`connect-src 'self'`) requires.
 *
 *     bun run build && bun run serve
 *
 * `PORT` (5181) and `LEADERBOARD_DB` (`data/leaderboard.sqlite`) change where
 * it listens and where it keeps the runs. Anyone who can reach it can send a
 * time: it takes only times a run can really take, with a name that could
 * have been typed in the game, but it can't tell whether the run happened.
 */
import { Database } from 'bun:sqlite';
import { mkdirSync, statSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import {
    enterableFullName,
    isIsoMoment,
    isRecord,
    isValidDuration,
    LEADERBOARD_SIZE,
} from '../src/lib/run-rules';

const PORT = Number(process.env.PORT ?? 5181);
const ROOT = resolve(import.meta.dir, '..');
const DIST = join(ROOT, 'dist');
const DATABASE = resolve(
    ROOT,
    process.env.LEADERBOARD_DB ?? 'data/leaderboard.sqlite',
);
/** A run as JSON is under 200 bytes: anything much bigger isn't one. */
const MAX_BODY_BYTES = 1024;
/** A run's id: 16 random bytes, as hex (see `shared-leaderboard.ts`). */
const RUN_ID = /^[0-9a-f]{32}$/;

/** As README.md asks of any host; HSTS only means something over HTTPS. */
const SECURITY_HEADERS = {
    'Content-Security-Policy': [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        "img-src 'self' blob: data:",
        "media-src 'self' blob:",
        "font-src 'self'",
        "connect-src 'self'",
        "worker-src 'self'",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // The camera and AR for the hunt in your own room, from this site only.
    'Permissions-Policy':
        'camera=(self), xr-spatial-tracking=(self), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
};

/** A run as the leaderboard keeps it. */
type Run = {
    id: string;
    durationMs: number;
    at: string;
    name: string | null;
};

mkdirSync(dirname(DATABASE), { recursive: true });
const db = new Database(DATABASE, { create: true, strict: true });
db.run('PRAGMA journal_mode = WAL');
db.run(`
    CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        duration_ms INTEGER NOT NULL,
        at TEXT NOT NULL,
        name TEXT
    )
`);
db.run('CREATE INDEX IF NOT EXISTS runs_fastest ON runs (duration_ms, at, id)');

const RUN_COLUMNS = 'id, duration_ms AS durationMs, at, name';
const fastestRuns = db.query<Run, { limit: number }>(
    `SELECT ${RUN_COLUMNS} FROM runs ORDER BY duration_ms, at, id LIMIT $limit`,
);
const runById = db.query<Run, { id: string }>(
    `SELECT ${RUN_COLUMNS} FROM runs WHERE id = $id`,
);
// A run sent again (its answer lost on the way) is kept once.
const addRun = db.query<
    never,
    { id: string; durationMs: number; at: string; name: string | null }
>(
    'INSERT OR IGNORE INTO runs (id, duration_ms, at, name) VALUES ($id, $durationMs, $at, $name)',
);
/** How many runs are ahead of one: faster, or as fast and run earlier. */
const runsAhead = db.query<
    { ahead: number },
    { durationMs: number; at: string; id: string }
>(`
    SELECT COUNT(*) AS ahead FROM runs
    WHERE duration_ms < $durationMs
        OR (duration_ms = $durationMs AND (at < $at OR (at = $at AND id < $id)))
`);
/** Someone's fastest time before a moment. */
const bestBefore = db.query<
    { best: number | null },
    { name: string; at: string }
>('SELECT MIN(duration_ms) AS best FROM runs WHERE name = $name AND at < $at');

/** The leaderboard, as the game reads it: no `name` on a run without one. */
function leaderboard(): object[] {
    return fastestRuns
        .all({ limit: LEADERBOARD_SIZE })
        .map(({ name, ...run }) => (name === null ? run : { ...run, name }));
}

/** A run as the game sends it, tidied; null for anything else. */
function toRun(value: unknown): Run | null {
    if (!isRecord(value)) {
        return null;
    }

    const { id, durationMs, at, name } = value;

    if (
        typeof id !== 'string' ||
        !RUN_ID.test(id) ||
        typeof durationMs !== 'number' ||
        !isValidDuration(durationMs) ||
        typeof at !== 'string' ||
        !isIsoMoment(at)
    ) {
        return null;
    }

    if (name === undefined) {
        return { id, durationMs, at, name: null };
    }

    const shownName = typeof name === 'string' ? enterableFullName(name) : null;

    return shownName === null ? null : { id, durationMs, at, name: shownName };
}

function json(value: unknown, status = 200): Response {
    return Response.json(value, {
        status,
        headers: { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' },
    });
}

/**
 * Keeps a finished run, and answers with its place on the leaderboard (null
 * when it's not on it), the runner's fastest time before it, and the
 * leaderboard as it is now.
 */
async function receiveRun(request: Request): Promise<Response> {
    // Not a form another site could send unasked: a page elsewhere can only
    // send JSON here after asking, and this server never says yes.
    if (!request.headers.get('Content-Type')?.startsWith('application/json')) {
        return json({ error: 'Send the run as JSON.' }, 415);
    }

    const body = await request.text();

    if (body.length > MAX_BODY_BYTES) {
        return json({ error: 'That is too long to be a run.' }, 413);
    }

    let run: Run | null;

    try {
        run = toRun(JSON.parse(body));
    } catch {
        run = null;
    }

    if (!run) {
        return json({ error: 'That is not a run the game could have made.' }, 400);
    }

    addRun.run(run);
    // As it was kept first, should this id have come before.
    const kept = runById.get({ id: run.id }) ?? run;
    const ahead =
        runsAhead.get({ durationMs: kept.durationMs, at: kept.at, id: kept.id })
            ?.ahead ?? 0;
    const previousBestMs =
        kept.name === null
            ? null
            : (bestBefore.get({ name: kept.name, at: kept.at })?.best ?? null);

    return json({
        rank: ahead < LEADERBOARD_SIZE ? ahead + 1 : null,
        previousBestMs,
        leaderboard: leaderboard(),
    });
}

/** A file of the built game, if the path is one; never anything outside it. */
function builtFile(pathname: string): Response {
    let path: string;

    try {
        path = decodeURIComponent(pathname);
    } catch {
        return new Response('Bad request', { status: 400, headers: SECURITY_HEADERS });
    }

    let file = resolve(DIST, `.${path}`);

    if (path.includes('\0') || (file !== DIST && !file.startsWith(DIST + sep))) {
        return new Response('Not found', { status: 404, headers: SECURITY_HEADERS });
    }

    if (statSync(file, { throwIfNoEntry: false })?.isDirectory()) {
        file = join(file, 'index.html');
    }

    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
        return new Response('Not found', { status: 404, headers: SECURITY_HEADERS });
    }

    // Hashed names never change; everything else is asked again each time,
    // so a new version shows at once (see README.md, Caching).
    const isHashed = file.startsWith(join(DIST, 'assets') + sep);

    return new Response(Bun.file(file), {
        headers: {
            ...SECURITY_HEADERS,
            'Cache-Control': isHashed
                ? 'public, max-age=31536000, immutable'
                : 'no-cache',
        },
    });
}

const server = Bun.serve({
    port: PORT,
    maxRequestBodySize: 16 * 1024,
    async fetch(request) {
        const { pathname } = new URL(request.url);
        const method = request.method;

        if (pathname === '/api/leaderboard') {
            return method === 'GET'
                ? json({ leaderboard: leaderboard() })
                : json({ error: 'Only GET.' }, 405);
        }

        if (pathname === '/api/runs') {
            return method === 'POST'
                ? receiveRun(request)
                : json({ error: 'Only POST.' }, 405);
        }

        if (pathname.startsWith('/api/')) {
            return json({ error: 'Not found.' }, 404);
        }

        if (method !== 'GET' && method !== 'HEAD') {
            return new Response('Method not allowed', {
                status: 405,
                headers: SECURITY_HEADERS,
            });
        }

        return builtFile(pathname);
    },
    error(error) {
        console.error(error);

        return json({ error: 'Something went wrong.' }, 500);
    },
});

const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((address) => address?.family === 'IPv4' && !address.internal)
    .map((address) => `http://${address?.address}:${server.port}`);

console.log(`Leaderboard: ${DATABASE}`);

if (!statSync(join(DIST, 'index.html'), { throwIfNoEntry: false })) {
    console.log('No built game in dist/ yet: run `bun run build` to serve it.');
}

console.log(
    `Serving on http://localhost:${server.port}${addresses.map((address) => `, ${address}`).join('')}`,
);
