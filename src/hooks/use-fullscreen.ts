import { useSyncExternalStore } from 'react';

function fullscreenListener(callback: () => void) {
    document.addEventListener('fullscreenchange', callback);

    return () => {
        document.removeEventListener('fullscreenchange', callback);
    };
}

// Loosely compared: a browser without the API (an iPhone) has neither, so
// `undefined` must count as not full screen, and not as allowed.
function isShowingFullscreen(): boolean {
    return document.fullscreenElement != null;
}

/**
 * Whether the game fills the screen, whether the browser can do that at all
 * (an iPhone only shows video full screen), and a way to switch between full
 * screen and the window. Esc leaves full screen too.
 */
export function useFullscreen(): {
    isFullscreen: boolean;
    canGoFullscreen: boolean;
    toggleFullscreen: () => void;
} {
    const isFullscreen = useSyncExternalStore(
        fullscreenListener,
        isShowingFullscreen,
    );
    const canGoFullscreen = document.fullscreenEnabled === true;

    return {
        isFullscreen,
        canGoFullscreen,
        toggleFullscreen: () => {
            // Refused (no click to allow it, or a frame that forbids it):
            // it just stays as it is.
            if (document.fullscreenElement) {
                document.exitFullscreen().catch(() => {});
            } else {
                document.documentElement.requestFullscreen().catch(() => {});
            }
        },
    };
}
