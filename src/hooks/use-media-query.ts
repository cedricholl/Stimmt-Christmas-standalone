import { useCallback, useSyncExternalStore } from 'react';

/** One `MediaQueryList` per query, however many components ask. */
const queryLists = new Map<string, MediaQueryList>();

function queryList(query: string): MediaQueryList {
    let list = queryLists.get(query);

    if (!list) {
        list = window.matchMedia(query);
        queryLists.set(query, list);
    }

    return list;
}

/** Whether a CSS media query matches, kept up to date as it changes. */
export function useMediaQuery(query: string): boolean {
    const subscribe = useCallback(
        (callback: () => void) => {
            const list = queryList(query);
            list.addEventListener('change', callback);

            return () => list.removeEventListener('change', callback);
        },
        [query],
    );

    return useSyncExternalStore(subscribe, () => queryList(query).matches);
}
