# Stimmt Christmas

A first-person Christmas game in the browser: it's Christmas Eve at the Stimmt
office and eight elf hats have gone missing. Find them as fast as you can, then
try the hidden objective and the darts challenge. Built with React, three.js
and Vite. The UI is in Dutch.

## Play locally

```sh
bun install
bun run dev        # http://localhost:5180
```

## Build and host

```sh
bun run build      # writes dist/
bun run preview    # serves dist/ to try the build
```

`dist/` is a static site that works from any host and any path (`base: './'`).
Upload the folder as-is.

- **Offline / install:** served over HTTPS (or from localhost), the build
  registers `sw.js`, which stores every file on the first visit. After that
  the game also starts without a connection, and browsers offer to install
  it as an app (`manifest.webmanifest`). The `offlineGame` plugin in
  `vite.config.ts` generates `sw.js` from `service-worker/sw.js`; its
  version changes with every built file, including those in `public/`.
  A tab still open on an old version reloads once if the game's code
  chunk is gone after an update (`office-walk.tsx`).
- **Share preview:** `og:image` in `index.html` is relative. Put the absolute
  URL of `og-image.png` there once the game has a domain.
- **Progress** (objectives, best times, sound and recording settings) is
  kept in `localStorage`, per browser. Hosted as plain files, that's all
  there is; for one leaderboard across devices, see below.
- **Clips:** with OPNEMEN switched on (main menu, or the briefing before a
  run; off by default), a run is recorded in the browser and you choose at
  the end whether to download the clip. Nothing is uploaded; an unsaved clip
  is thrown away.

## Elf hats in your own room (AR)

On a phone, the main menu has **IN JE KAMER**: eight elf hats float round
you in the camera's picture, and you tap them to take them. The best time
is kept per browser, apart from the office's leaderboard.

- **Android (Chrome):** WebXR AR. The hats stay put in the room and you
  walk up to them; with the floor known, they stand on it or float at
  table and shelf height, with a shadow below.
- **iPhone and others without WebXR AR:** the camera's picture with the
  hats over it, turned by the motion sensor (iOS asks for it on BEGINNEN).
  You turn round to find them, but can't walk closer. Without the sensor,
  you swipe to look round.
- Only over HTTPS or on `localhost`: browsers keep the camera and AR from
  other pages. Opened over plain HTTP on the network (`bun run serve`),
  the menu item doesn't show.
- Nothing from the camera is recorded or sent.
- While developing (`bun run dev`), it also shows on a computer with a
  camera, to try it on: drag to look round.

## Shared leaderboard

To have every laptop at the party on one leaderboard, run the game from
the small Bun server in `server/` instead of a plain host:

```sh
bun run build
bun run serve      # http://localhost:5181, and the network addresses it prints
```

It serves `dist/` with the headers below, and keeps every finished run in
one SQLite file, `data/leaderboard.sqlite`. Set `PORT` or `LEADERBOARD_DB`
to change where it listens or keeps them. To start the leaderboard over,
stop the server and delete that file.

- The leaderboard shows the 10 fastest runs of everyone; the finish screen
  says where a run stands among them. Without the server (a plain host, or
  offline) the game shows this browser's times, as before.
- A run that can't be sent right away is kept and sent with a later one.
- The server takes only times a run can really take and names that could
  have been typed in the game, but anyone on the network can send one: it
  can't tell whether the run happened. Don't hang real prizes on it.
- Opened over plain HTTP on the network (not `localhost`), browsers don't
  allow the offline copy or installing it as an app; the game itself works.

While developing, run `bun run serve` next to `bun run dev`: Vite passes
`/api` on to it.

## Change the office

The level is a Sweet Home 3D plan: replace `public/maps/stimmt-office.sh3d`.

## Hosting

Give the game its own (sub)domain, such as `xmas.example.com`, rather than
a folder on a site shared with other apps: progress, the offline store and
`Clear-Site-Data` all work per origin.

The build puts a content security policy in `index.html` as a `<meta>`
tag. Where the host can send headers, send these as well:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(self), xr-spatial-tracking=(self), microphone=(), geolocation=()
Cross-Origin-Opener-Policy: same-origin
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

Leave `fullscreen` out of `Permissions-Policy`: the game uses it, and
`camera` and `xr-spatial-tracking` for the hunt in your own room.

Caching:

- `index.html` (and the folder URL), `sw.js`, `manifest.webmanifest` and
  `maps/*.sh3d`: `Cache-Control: no-cache`, so updates arrive.
- `assets/*` (names hashed): `Cache-Control: public, max-age=31536000, immutable`.

### Retiring the service worker

Deleting `sw.js` from the host is not enough: browsers that have it keep
the old copy. Instead, upload this as `sw.js` in place of the built one:

```js
// Clears this copy of the game's offline store and unregisters itself.
const folder = new URL(self.registration.scope).pathname;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((key) =>
                            key.startsWith(`stimmt-christmas-${folder}-`) ||
                            /^stimmt-christmas-[0-9a-f]+$/.test(key),
                        )
                        .map((key) => caches.delete(key)),
                ),
            )
            .then(() => self.registration.unregister()),
    );
});
```

Browsers pick it up on the next visit (serve it with `no-cache`), and open
tabs run without it after a reload. The built page still registers
`sw.js` on every load, so also remove that from `src/main.tsx` before the
next build, or this file is installed again (harmlessly) each visit.

Or, on HTTPS, send `Clear-Site-Data: "storage"` with `sw.js` (browsers
fetch that from the network, past the worker). That clears every service
worker and store of the whole origin, but also `localStorage`: progress and
best times are gone, on every visit while the header is there. Use it only
when the file above can't be, and take it down again after a while.
