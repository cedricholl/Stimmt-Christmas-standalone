/*
 * Keeps the game playable offline: on install it stores every file of the
 * build (the page, the code, the fonts and the office map), and after that
 * answers from that store when the network can't.
 *
 * The page and the map are asked for fresh first, so a new version or a
 * changed map shows as soon as there's a connection; everything else has a
 * hash in its name, so a stored copy is always the right one.
 *
 * Only this worker's own store is read or cleared: another app on the same
 * site, or another copy of the game in a different folder, keeps its own.
 *
 * Filled in by the `offlineGame` plugin in vite.config.ts at build time.
 */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;

/** The folder the game is served from, such as `/` or `/xmas/`. */
const FOLDER = new URL(self.registration.scope).pathname;

/** Every version of this copy of the game stores under this name and its version. */
const CACHE_PREFIX = `stimmt-christmas-${FOLDER}-`;
const CACHE = `${CACHE_PREFIX}${VERSION}`;

/**
 * A response as if it came straight from its own address. One the host
 * redirected to (`/` to `/index.html`, say) can't answer a page being opened,
 * so the browser would refuse it offline; a copy without the redirect can.
 */
function withoutRedirect(response) {
    if (!response.redirected) {
        return Promise.resolve(response);
    }

    return response.blob().then(
        (body) =>
            new Response(body, {
                status: response.status,
                statusText: response.statusText,
                headers: response.headers,
            }),
    );
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(CACHE)
            .then((cache) =>
                Promise.all(
                    PRECACHE.map((path) => {
                        const url = new URL(path, self.registration.scope).href;

                        // Past the browser's HTTP cache: a start page kept
                        // there may be the old one, asking for files this
                        // version no longer has.
                        return fetch(url, { cache: 'no-cache' })
                            .then((response) => {
                                // As `cache.addAll` would: one missing file
                                // and this version isn't installed.
                                if (!response.ok) {
                                    throw new Error(`${url}: ${response.status}`);
                                }

                                return withoutRedirect(response);
                            })
                            .then((response) => cache.put(url, response));
                    }),
                ),
            )
            .then(() => self.skipWaiting()),
    );
});

/**
 * Whether a store holds an older version of this copy of the game. A version
 * is hexadecimal and the folder ends in a slash, so a copy in a folder below
 * this one never matches. Stores from before the folder was in the name
 * (`stimmt-christmas-<version>`) are ours only if they hold this start page.
 */
function isOlderCache(key) {
    if (key === CACHE) {
        return Promise.resolve(false);
    }

    if (key.startsWith(CACHE_PREFIX)) {
        return Promise.resolve(/^[0-9a-f]+$/.test(key.slice(CACHE_PREFIX.length)));
    }

    if (/^stimmt-christmas-[0-9a-f]+$/.test(key)) {
        return caches
            .open(key)
            .then((cache) => cache.match(self.registration.scope, { ignoreVary: true }))
            .then(Boolean);
    }

    return Promise.resolve(false);
}

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys.map((key) =>
                        isOlderCache(key).then((isOlder) => isOlder && caches.delete(key)),
                    ),
                ),
            )
            .then(() => self.clients.claim()),
    );
});

/** The start page: the folder itself, or `index.html` in it. */
function isStartPage(url) {
    return url.pathname === FOLDER || url.pathname === `${FOLDER}index.html`;
}

function isHtml(response) {
    return (response.headers.get('Content-Type') ?? '').includes('text/html');
}

/**
 * Whether a response is really a map: a zip, which starts with "PK". A host
 * that answers a missing file with its start page (status 200, HTML) would
 * otherwise have that kept as the map, and the game wouldn't load offline.
 */
function isZip(response) {
    if (isHtml(response) || !response.body) {
        return Promise.resolve(false);
    }

    const reader = response.body.getReader();

    return reader
        .read()
        .then(({ value }) => {
            reader.cancel().catch(() => {});

            return !!value && value.length >= 2 && value[0] === 0x50 && value[1] === 0x4b;
        })
        .catch(() => false);
}

/**
 * Asks the network first and keeps a good answer under `key`; offline, answers
 * with what was kept under that key. `isWorthKeeping` gets a copy of the
 * answer to read, and may answer with a promise.
 */
function freshFirst(event, key, isWorthKeeping) {
    const { request } = event;

    return fetch(request)
        .then((response) => {
            if (response.ok) {
                const copy = response.clone();
                event.waitUntil(
                    Promise.resolve(isWorthKeeping(copy.clone()))
                        .then((isWorth) =>
                            isWorth ? caches.open(CACHE).then((cache) => cache.put(key, copy)) : undefined,
                        )
                        .catch(() => {}),
                );
            }

            return response;
        })
        .catch(() =>
            caches
                .open(CACHE)
                .then((cache) => cache.match(key, { ignoreSearch: true, ignoreVary: true }))
                .then((stored) => stored ?? Response.error()),
        );
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);

    if (request.method !== 'GET' || url.origin !== self.location.origin) {
        return;
    }

    // The shared leaderboard (`server/index.ts`): always asked fresh, and
    // when it can't be reached, the game knows to use its own.
    if (url.pathname.startsWith(`${FOLDER}api/`)) {
        return;
    }

    if (request.mode === 'navigate') {
        // Only the start page is kept, and only as a page: opening any other
        // file in the folder in a tab (an icon, say) goes to the network as
        // usual and never takes the start page's place.
        if (isStartPage(url)) {
            event.respondWith(freshFirst(event, self.registration.scope, isHtml));
        }

        return;
    }

    if (url.pathname.endsWith('.sh3d')) {
        event.respondWith(freshFirst(event, request, isZip));

        return;
    }

    // `ignoreVary`: a host may answer `Vary: Origin`, and the page asks for
    // its scripts with an Origin header, which the copies stored on install
    // were fetched without. They're the same files all the same.
    event.respondWith(
        caches
            .open(CACHE)
            .then((cache) => cache.match(request, { ignoreVary: true }))
            .then((stored) => stored ?? fetch(request)),
    );
});
