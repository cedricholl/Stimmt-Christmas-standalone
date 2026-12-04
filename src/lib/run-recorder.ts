import { duration, number } from '@/lib/format';
import { HAT_PIXELS, PHONE_PIXELS } from '@/lib/pixels';
import type { Pixels } from '@/lib/pixels';

/** A finished clip of a run, ready to watch, save or throw away. */
export type Clip = {
    /** An object URL for the clip: for the preview, and to save it. */
    url: string;
    /** What it's saved as: the game, the day and the time of the run. */
    fileName: string;
    sizeBytes: number;
};

/** What the clip shows over the view, as the screen does while you play. */
export type ClipHud = {
    elapsedMs: number;
    hatsFound: number;
    hatsTotal: number;
    isCarryingPhone: boolean;
};

export type RunRecorder = {
    /** Starts recording, or goes on after a pause. */
    resume: () => void;
    /** Stops for now, so the pause isn't in the clip. */
    pause: () => void;
    /** Whether frames are being recorded now: not before, paused or after. */
    isRecording: () => boolean;
    /** One frame of the run: the view as drawn, and the clock and hats over it. */
    drawFrame: (view: HTMLCanvasElement, hud: ClipHud) => void;
    /**
     * Ends the recording, and makes the clip; null when nothing was
     * recorded. Only once: after that, it gives the same clip.
     */
    finish: () => Promise<Clip | null>;
};

/** The clip's size: 720p, the view cut to fit whatever the window's shape. */
const WIDTH = 1280;
const HEIGHT = 720;
/** Frames a second in the clip: the game draws more, which needn't all be kept. */
const FPS = 30;
/** Sharp enough for a fast-moving view, and about 20 MB a minute. */
const VIDEO_BITS_PER_SECOND = 2_500_000;
/** How often (ms) the recorder hands over what it has, so a crash loses little. */
const SLICE_MS = 1000;

/**
 * The formats to record in, best first: MP4 plays and shares most anywhere;
 * WebM is what some browsers (Firefox) can make instead.
 */
const FORMATS = [
    { mimeType: 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
];

/** Whether this browser can record a clip of a run at all. */
export function canRecordRuns(): boolean {
    return (
        typeof MediaRecorder !== 'undefined' &&
        typeof HTMLCanvasElement.prototype.captureStream === 'function' &&
        FORMATS.some(({ mimeType }) => MediaRecorder.isTypeSupported(mimeType))
    );
}

/**
 * Records a run, with the game's sound if there is any: what's drawn is
 * copied, frame by frame, onto a canvas of its own with the clock and the
 * hats over it, and that is what's recorded. Null when this browser can't.
 */
export function createRunRecorder(sound: MediaStream | null): RunRecorder | null {
    if (!canRecordRuns()) {
        return null;
    }

    const format = FORMATS.find(({ mimeType }) =>
        MediaRecorder.isTypeSupported(mimeType),
    )!;
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext('2d');

    if (!context) {
        return null;
    }

    const picture = canvas.captureStream(FPS);
    const stream = new MediaStream([
        ...picture.getVideoTracks(),
        ...(sound?.getAudioTracks() ?? []),
    ]);
    const recorder = new MediaRecorder(stream, {
        mimeType: format.mimeType,
        videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
    });
    const chunks: Blob[] = [];
    let lastFrameAt = -Infinity;
    let clip: Promise<Clip | null> | null = null;
    const startedAt = new Date();

    recorder.addEventListener('dataavailable', (event) => {
        if (event.data.size > 0) {
            chunks.push(event.data);
        }
    });

    return {
        resume: () => {
            if (clip) {
                return;
            }

            if (recorder.state === 'inactive') {
                recorder.start(SLICE_MS);
            } else if (recorder.state === 'paused') {
                recorder.resume();
            }
        },
        pause: () => {
            if (recorder.state === 'recording') {
                recorder.pause();
            }
        },
        isRecording: () => recorder.state === 'recording',
        drawFrame: (view, hud) => {
            const now = performance.now();

            if (recorder.state !== 'recording' || now - lastFrameAt < 1000 / FPS - 2) {
                return;
            }

            lastFrameAt = now;
            drawCovering(context, view);
            drawHud(context, hud);
        },
        finish: () => {
            clip ??= new Promise<Clip | null>((resolve) => {
                // Only the picture's own track: the sound's belongs to the game.
                const done = (): void => {
                    picture.getTracks().forEach((track) => track.stop());
                    const blob = new Blob(chunks, { type: recorder.mimeType });
                    chunks.length = 0;

                    resolve(
                        blob.size === 0
                            ? null
                            : {
                                  url: URL.createObjectURL(blob),
                                  fileName: `stimmt-christmas-${fileStamp(startedAt)}.${format.extension}`,
                                  sizeBytes: blob.size,
                              },
                    );
                };

                if (recorder.state === 'inactive') {
                    done();

                    return;
                }

                recorder.addEventListener('stop', done, { once: true });
                recorder.stop();
            });

            return clip;
        },
    };
}

/** Saves a clip to the computer, as a download. */
export function saveClip(clip: Clip): void {
    const link = document.createElement('a');
    link.href = clip.url;
    link.download = clip.fileName;
    document.body.append(link);
    link.click();
    link.remove();
}

/**
 * Lets a clip go, so its memory is freed. Later rather than at once when
 * it's just been saved: the download may still be reading it.
 */
export function releaseClip(clip: Clip, { wasSaved = false } = {}): void {
    if (wasSaved) {
        // Long enough for a browser that asks first whether to download.
        window.setTimeout(() => URL.revokeObjectURL(clip.url), 5 * 60_000);
    } else {
        URL.revokeObjectURL(clip.url);
    }
}

/** A clip's size, as people say it: "18 MB". */
export function clipSize({ sizeBytes }: Clip): string {
    return sizeBytes < 1_000_000
        ? `${number(Math.max(1, Math.round(sizeBytes / 1000)))} kB`
        : `${number(Math.round(sizeBytes / 1_000_000))} MB`;
}

/** "2026-11-27-1534": when the run was, for its file's name. */
function fileStamp(at: Date): string {
    const two = (value: number): string => String(value).padStart(2, '0');

    return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}`;
}

/** The view, filling the clip: cut at the sides or the top, never squashed. */
function drawCovering(
    context: CanvasRenderingContext2D,
    view: HTMLCanvasElement,
): void {
    const scale = Math.max(WIDTH / view.width, HEIGHT / view.height);
    const width = view.width * scale;
    const height = view.height * scale;

    context.drawImage(
        view,
        (WIDTH - width) / 2,
        (HEIGHT - height) / 2,
        width,
        height,
    );
}

const INK = '#05120c';
const SNOW = '#f4ecd8';
const GOLD = '#e7b744';
/** How big (px) a pixel of the pixel art is in the clip. */
const ART_PIXEL = 2.5;
const shapes = new Map<string, Path2D>();

function drawPixels(
    context: CanvasRenderingContext2D,
    pixels: Pixels,
    x: number,
    y: number,
): void {
    context.save();
    context.translate(x, y);
    context.scale(ART_PIXEL, ART_PIXEL);

    for (const { fill, d, opacity = 1 } of pixels) {
        let shape = shapes.get(d);

        if (!shape) {
            shape = new Path2D(d);
            shapes.set(d, shape);
        }

        context.globalAlpha = opacity;
        context.fillStyle = fill;
        context.fill(shape);
    }

    context.restore();
}

/**
 * The clock, the hats and the phone in your hands, top middle as they are on
 * screen, and the game's name in a corner, so a clip says what it is.
 */
function drawHud(context: CanvasRenderingContext2D, hud: ClipHud): void {
    const art = 12 * ART_PIXEL;
    const time = duration(hud.elapsedMs);
    const hats = `${number(hud.hatsFound)}/${number(hud.hatsTotal)}`;

    context.font = '30px VT323, ui-monospace, monospace';
    context.textBaseline = 'middle';
    const pad = 14;
    const timeWidth = context.measureText(time).width;
    const hatsWidth = context.measureText(hats).width;
    const widths = [
        timeWidth + pad * 2,
        art + 6 + hatsWidth + pad * 2,
        ...(hud.isCarryingPhone ? [art + pad * 2] : []),
    ];
    const total = widths.reduce((sum, width) => sum + width, 0);
    const height = 42;
    const top = 14;
    const middle = top + height / 2;
    let x = (WIDTH - total) / 2;

    context.fillStyle = 'rgb(5 18 12 / 0.8)';
    context.fillRect(x, top, total, height);
    context.strokeStyle = INK;
    context.lineWidth = 2;
    context.strokeRect(x, top, total, height);

    context.fillStyle = SNOW;
    context.fillText(time, x + pad, middle + 1);
    x += widths[0];

    context.fillStyle = 'rgb(244 236 216 / 0.2)';
    context.fillRect(x - 1, top + 2, 2, height - 4);
    drawPixels(context, HAT_PIXELS, x + pad, middle - art / 2);
    context.fillStyle = SNOW;
    context.fillText(hats, x + pad + art + 6, middle + 1);
    x += widths[1];

    if (hud.isCarryingPhone) {
        context.fillStyle = 'rgb(244 236 216 / 0.2)';
        context.fillRect(x - 1, top + 2, 2, height - 4);
        drawPixels(context, PHONE_PIXELS, x + pad, middle - art / 2);
    }

    context.font = '14px "Press Start 2P", ui-monospace, monospace';
    context.textBaseline = 'alphabetic';
    context.fillStyle = INK;
    context.fillText('STIMMT CHRISTMAS', 22, HEIGHT - 18);
    context.fillStyle = GOLD;
    context.fillText('STIMMT CHRISTMAS', 20, HEIGHT - 20);
}
