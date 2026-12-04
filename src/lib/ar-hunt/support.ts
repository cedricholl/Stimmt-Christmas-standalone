/**
 * Whether this phone can hunt elf hats in your own room, and starting that
 * up on a tap. Kept apart from the hunt itself, which brings three.js: the
 * menu asks this, and the tap has to ask for the camera before anything is
 * loaded, or the browser no longer counts it as a tap.
 */

/**
 * How the hunt sees your room. `xr`: WebXR's AR, which follows the phone
 * through the room, so you walk up to a hat (Chrome on Android). `camera`:
 * the camera's picture with the hats over it, which only follows the phone
 * turning, by its motion sensor (an iPhone, which has no WebXR).
 */
export type ArMode = 'xr' | 'camera';

/** What the hunt runs on, once you've allowed it. */
export type ArSource =
    | { mode: 'xr'; session: XRSession }
    | { mode: 'camera'; stream: MediaStream };

/** Why the hunt couldn't start, for what to tell you. */
export type ArFailure = 'cameraDenied' | 'noCamera' | 'failed';

export class ArStartError extends Error {
    constructor(
        readonly reason: ArFailure,
        cause?: unknown,
    ) {
        super(`The AR hunt couldn't start: ${reason}.`, { cause });
    }
}

/** iOS asks before a page may read the motion sensor; others just allow it. */
type MotionPermission = {
    requestPermission?: () => Promise<'granted' | 'denied'>;
};

/**
 * How this browser can show the hunt, best first; null if it can't. Only on
 * HTTPS (or localhost): browsers keep the camera and AR from other pages.
 */
export async function arModeOf(): Promise<ArMode | null> {
    if (!window.isSecureContext) {
        return null;
    }

    try {
        if (await navigator.xr?.isSessionSupported('immersive-ar')) {
            return 'xr';
        }
    } catch {
        // Not allowed here (a frame, a policy): try the camera instead.
    }

    return typeof navigator.mediaDevices?.getUserMedia === 'function' &&
        'DeviceOrientationEvent' in window
        ? 'camera'
        : null;
}

/**
 * Asks for the camera (and AR, or the motion sensor) and starts it: call it
 * straight from the tap, before anything else waits. `overlay` is shown over
 * the room in AR: the timer, the buttons.
 */
export function beginAr(mode: ArMode, overlay: HTMLElement): Promise<ArSource> {
    return mode === 'xr' ? beginXr(overlay) : beginCamera();
}

function beginXr(overlay: HTMLElement): Promise<ArSource> {
    const xr = navigator.xr;

    if (!xr) {
        return Promise.reject(new ArStartError('failed'));
    }

    return xr
        .requestSession('immersive-ar', {
            optionalFeatures: ['local-floor', 'dom-overlay'],
            domOverlay: { root: overlay },
        })
        .then(
            (session): ArSource => ({ mode: 'xr', session }),
            (error: unknown) => {
                throw new ArStartError(
                    error instanceof DOMException &&
                    error.name === 'NotAllowedError'
                        ? 'cameraDenied'
                        : 'failed',
                    error,
                );
            },
        );
}

function beginCamera(): Promise<ArSource> {
    // Both asked at once, both within the tap: iOS only asks about the
    // motion sensor on one. Refused, you swipe to look round instead (the
    // hunt finds out by hearing nothing from it).
    (DeviceOrientationEvent as unknown as MotionPermission)
        .requestPermission?.()
        .catch(() => {});
    const stream = navigator.mediaDevices.getUserMedia({
        video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
        },
        audio: false,
    });

    return stream.then(
        (granted): ArSource => ({ mode: 'camera', stream: granted }),
        (error: unknown) => {
            const name = error instanceof DOMException ? error.name : '';

            throw new ArStartError(
                name === 'NotAllowedError' || name === 'SecurityError'
                    ? 'cameraDenied'
                    : name === 'NotFoundError' ||
                        name === 'OverconstrainedError' ||
                        name === 'NotReadableError'
                      ? 'noCamera'
                      : 'failed',
                error,
            );
        },
    );
}

/** Lets go of what `beginAr` started, when the hunt itself never came to. */
export function endAr(source: ArSource): void {
    if (source.mode === 'xr') {
        source.session.end().catch(() => {});
    } else {
        source.stream.getTracks().forEach((track) => track.stop());
    }
}
