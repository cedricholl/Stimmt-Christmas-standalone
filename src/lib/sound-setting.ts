import { storedFlag } from '@/lib/stored-flag';

const STORAGE_KEY = 'stimmt-christmas-muted';

/** Where older versions of the game kept it, under a name another game could use. */
const OLD_STORAGE_KEY = 'office-game-muted';

/**
 * Moves the setting from where older versions kept it, once: kept if it was
 * set there and not here yet, then the old one is removed.
 */
function moveOldSetting(): void {
    try {
        const old = localStorage.getItem(OLD_STORAGE_KEY);

        if (old === null) {
            return;
        }

        if (localStorage.getItem(STORAGE_KEY) === null) {
            localStorage.setItem(STORAGE_KEY, old === '1' ? '1' : '0');
        }

        localStorage.removeItem(OLD_STORAGE_KEY);
    } catch {
        // Blocked storage: there's nothing kept to move.
    }
}

moveOldSetting();

/** Whether the game's sound is off, remembered so it stays off next time. */
const muted = storedFlag(STORAGE_KEY, false);

/** Whether the game's sound is off on this browser. */
export const isSoundMuted = muted.get;

/**
 * Turns the sound off or on, and remembers it. The game calls this for M and
 * its own setting; the menus call it while there's no game yet.
 */
export const setSoundMuted = muted.set;

/** Whether the sound is off, kept up to date wherever it's changed. */
export const useSoundMuted = muted.use;
