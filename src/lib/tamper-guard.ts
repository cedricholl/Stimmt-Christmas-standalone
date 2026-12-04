/**
 * Runs first, before any other code on the page (see `main.tsx`), so a
 * script typed into the console later can't change what the game counts on:
 *
 * - `Math` is frozen and can't be swapped, so the clock (`Math.round`) and
 *   the walls (`Math.hypot`) can't be bent to finish in no time or walk
 *   through them.
 * - The browser's crypto is taken now, so where the hats go can't be fixed
 *   in advance by swapping `crypto.getRandomValues` before SPELEN loads the
 *   game.
 * - three.js's devtools hook can't be set later, which would hand the whole
 *   scene to the console (every hat, the phone, the camera).
 *
 * It only raises the bar: an extension or a script that runs before the page
 * still can. A time on the leaderboard is never proof; see `progress.ts`.
 */

Object.freeze(Math);
Object.defineProperty(globalThis, 'Math', {
    value: Math,
    writable: false,
    configurable: false,
});

/**
 * A random number from 0 up to 1 from the browser's crypto, as it was when
 * the page loaded; null without crypto.
 */
export const cryptoRandom: (() => number) | null = (() => {
    const crypto = globalThis.crypto;

    if (typeof crypto?.getRandomValues !== 'function') {
        return null;
    }

    const getRandomValues = crypto.getRandomValues.bind(crypto);
    const word = new Uint32Array(1);

    return () => getRandomValues(word)[0] / 2 ** 32;
})();

// Left alone when the three.js devtools extension already set it: that's
// someone looking on purpose, with tools that can do more than this anyway.
if (!('__THREE_DEVTOOLS__' in globalThis)) {
    Object.defineProperty(globalThis, '__THREE_DEVTOOLS__', {
        value: undefined,
        writable: false,
        configurable: false,
    });
}
