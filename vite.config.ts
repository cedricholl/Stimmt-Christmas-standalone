import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/**
 * Every file of the game in a folder and the folders in it, as paths from
 * that folder.
 */
function filesIn(folder: string): string[] {
    return readdirSync(folder, { recursive: true, withFileTypes: true })
        // Not `.DS_Store`, `.htaccess`, `_headers` or `_redirects`: files
        // for the host that it doesn't serve, and one missing file stops
        // the offline copy from installing.
        .filter(
            (entry) =>
                entry.isFile() &&
                !entry.name.startsWith('.') &&
                !entry.name.startsWith('_'),
        )
        .map((entry) =>
            relative(folder, join(entry.parentPath, entry.name)).replaceAll(
                '\\',
                '/',
            ),
        );
}

/**
 * Adds `sw.js` to the build: the service worker in `service-worker/`, with
 * the list of every built file to store for offline play, and a version
 * that changes whenever any of them does.
 */
function offlineGame(): Plugin {
    return {
        name: 'offline-game',
        apply: 'build',
        generateBundle(_options, bundle) {
            const publicFolder = fileURLToPath(
                new URL('./public', import.meta.url),
            );
            const publicFiles = filesIn(publicFolder);
            const files = ['./', ...Object.keys(bundle), ...publicFiles]
                .filter((file) => !file.endsWith('.map'))
                .filter((file) => file !== 'index.html')
                // Never asked for by a browser that has service workers:
                // the older font format (they all take `.woff2`), and the
                // picture for a shared link, which only other sites fetch.
                .filter((file) => !file.endsWith('.woff'))
                .filter((file) => file !== 'og-image.png')
                .sort();
            const template = readFileSync(
                new URL('./service-worker/sw.js', import.meta.url),
                'utf8',
            );
            const hash = createHash('sha256')
                .update(template)
                .update(
                    Object.values(bundle)
                        .map((output) =>
                            output.type === 'chunk' ? output.code : output.source,
                        )
                        .join(''),
                )
                .update(files.join());

            // The files in `public/` (the map, the manifest, the icons) keep
            // their names when they change, so their contents count too.
            for (const file of [...publicFiles].sort()) {
                hash.update(file).update(readFileSync(join(publicFolder, file)));
            }

            const version = hash.digest('hex').slice(0, 12);
            const source = template
                .replace('__VERSION__', version)
                .replace('__PRECACHE__', JSON.stringify(files));

            this.emitFile({ type: 'asset', fileName: 'sw.js', source });
        },
    };
}

/**
 * What the built page may load: only its own files, plus the blob and data
 * URLs the game makes for textures and recorded clips. Nothing inline, no
 * other sites. `frame-ancestors` only works as a header; see README.md.
 */
const CONTENT_SECURITY_POLICY = [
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
].join('; ');

/**
 * Puts the content security policy in the built page, right after its
 * charset, so it also holds on hosts that can't send headers and offline.
 * Not while developing, where Vite's hot reload needs inline scripts.
 */
function contentSecurityPolicy(): Plugin {
    return {
        name: 'content-security-policy',
        apply: 'build',
        transformIndexHtml(html) {
            const charset = /<meta charset="[^"]*"\s*\/?>/i;

            if (!charset.test(html)) {
                throw new Error(
                    'index.html needs a <meta charset> to put the content security policy after.',
                );
            }

            return html.replace(
                charset,
                (tag) =>
                    `${tag}\n        <meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}" />`,
            );
        },
    };
}

export default defineConfig({
    // Relative, so the built `dist` folder works from any path or host.
    base: './',
    plugins: [react(), tailwindcss(), contentSecurityPolicy(), offlineGame()],
    // three.js and the game engine load as one chunk, only once you choose SPELEN.
    build: { chunkSizeWarningLimit: 1000 },
    server: {
        port: 5180,
        // The shared leaderboard, from `bun run serve` (see README.md).
        proxy: { '/api': 'http://localhost:5181' },
    },
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
        },
    },
});
