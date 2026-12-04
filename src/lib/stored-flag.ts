import { useSyncExternalStore } from 'react';

export type StoredFlag = {
    get: () => boolean;
    set: (next: boolean) => void;
    /** The flag, kept up to date wherever it's changed. */
    use: () => boolean;
};

/**
 * An on-or-off setting remembered on this browser: `fallback` until it's
 * first changed, or when storage is blocked (then it lasts this visit only).
 */
export function storedFlag(key: string, fallback: boolean): StoredFlag {
    const listeners = new Set<() => void>();
    let value = read();

    function read(): boolean {
        try {
            const stored = localStorage.getItem(key);

            return stored === null ? fallback : stored === '1';
        } catch {
            return fallback;
        }
    }

    function subscribe(listener: () => void): () => void {
        listeners.add(listener);

        return () => listeners.delete(listener);
    }

    return {
        get: () => value,
        set: (next) => {
            value = next;

            try {
                localStorage.setItem(key, next ? '1' : '0');
            } catch {
                // Private browsing: it's set for now, not remembered.
            }

            listeners.forEach((listener) => listener());
        },
        use: () => useSyncExternalStore(subscribe, () => value),
    };
}
