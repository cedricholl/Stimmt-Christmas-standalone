import { Play, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { PixelButton } from '@/components/pixel-button';
import { PixelHat } from '@/components/pixel-art';
import { recordArHunt, useArBestMs } from '@/lib/ar-best';
import type { ArHunt as Hunt } from '@/lib/ar-hunt/ar-hunt';
import { ArStartError, beginAr, endAr } from '@/lib/ar-hunt/support';
import type { ArFailure, ArMode } from '@/lib/ar-hunt/support';
import { duration, number } from '@/lib/format';
import { cn } from '@/lib/utils';

/** How many hats there are, as the hunt has it (`AR_HATS`), before it's loaded. */
const HATS = 8;
/** How long (ms) the hint on how to play stays on screen. */
const HINT_DURATION = 6000;
/** How often (ms) the timer on screen catches up with the hunt's. */
const TIMER_TICK = 100;

type Phase =
    | { kind: 'intro' }
    | { kind: 'starting' }
    | { kind: 'playing' }
    | { kind: 'finished'; durationMs: number; previousBestMs: number | null }
    | { kind: 'failed'; reason: ArFailure };

const FAILURES: Record<ArFailure, string> = {
    cameraDenied:
        'Je browser gaf geen toegang tot de camera. Sta die toe in de instellingen van je browser en probeer het nog een keer.',
    noCamera: 'Er is geen camera gevonden die we kunnen gebruiken.',
    failed: 'Het lukte niet om de camera te starten op deze telefoon.',
};

/**
 * Elf hats in your own room: what to do, a button to start the camera, and
 * then the hunt over its picture, with the clock, the hats found, an arrow
 * to the next one and a button to stop. Every hat found shows your time.
 */
export function ArHunt({ mode, onQuit }: { mode: ArMode; onQuit: () => void }) {
    const bestMs = useArBestMs();
    const [phase, setPhase] = useState<Phase>({ kind: 'intro' });
    const [found, setFound] = useState(0);
    const [elapsedMs, setElapsedMs] = useState(0);
    const [hint, setHint] = useState<string | null>(null);
    /** In AR, what's shown over the room: this whole screen. */
    const rootRef = useRef<HTMLDivElement>(null);
    const stageRef = useRef<HTMLDivElement>(null);
    const guideRef = useRef<HTMLDivElement>(null);
    const huntRef = useRef<Hunt | null>(null);
    const isMountedRef = useRef(false);
    const isRunning = phase.kind === 'playing' || phase.kind === 'finished';

    useEffect(() => {
        isMountedRef.current = true;
        // Fetched while you read what to do, so the tap doesn't wait for it.
        import('@/lib/ar-hunt/ar-hunt').catch(() => {});

        return () => {
            isMountedRef.current = false;
            huntRef.current?.dispose();
            huntRef.current = null;
        };
    }, []);

    // A tap on a button or a screen over the room is that, not a tap
    // into the room at a hat behind it.
    useEffect(() => {
        const root = rootRef.current;
        const onBeforeSelect = (event: Event): void => {
            if (
                event.target instanceof Element &&
                event.target.closest('button, [data-ar-ui]')
            ) {
                event.preventDefault();
            }
        };

        root?.addEventListener('beforexrselect', onBeforeSelect);

        return () => root?.removeEventListener('beforexrselect', onBeforeSelect);
    }, []);

    useEffect(() => {
        if (phase.kind !== 'playing') {
            return;
        }

        const tick = window.setInterval(() => {
            setElapsedMs(huntRef.current?.elapsedMs() ?? 0);
        }, TIMER_TICK);

        return () => window.clearInterval(tick);
    }, [phase.kind]);

    useEffect(() => {
        if (!hint) {
            return;
        }

        const timeout = window.setTimeout(() => setHint(null), HINT_DURATION);

        return () => window.clearTimeout(timeout);
    }, [hint]);

    const start = useCallback(() => {
        const root = rootRef.current;
        const stage = stageRef.current;
        const guide = guideRef.current;

        if (!root || !stage || !guide) {
            return;
        }

        setPhase({ kind: 'starting' });
        // Asked right away, within the tap: see `beginAr`.
        beginAr(mode, root)
            .then(async (source) => {
                try {
                    const { startArHunt } = await import('@/lib/ar-hunt/ar-hunt');

                    if (!isMountedRef.current) {
                        endAr(source);

                        return null;
                    }

                    const hunt = await startArHunt(stage, source, guide, {
                        onHatFound: (count, total, ms) => {
                            setFound(count);
                            setElapsedMs(ms);

                            if (count === total) {
                                setPhase({
                                    kind: 'finished',
                                    durationMs: ms,
                                    ...recordArHunt(ms),
                                });
                            }
                        },
                        onEnded: () => {
                            huntRef.current?.dispose();
                            huntRef.current = null;
                            setPhase({ kind: 'intro' });
                        },
                        onSwipeToLook: () =>
                            setHint(
                                'Je telefoon geeft niet door hoe je hem draait: veeg over het scherm om rond te kijken.',
                            ),
                    });

                    return hunt;
                } catch (error) {
                    endAr(source);
                    throw error;
                }
            })
            .then((hunt) => {
                if (!hunt) {
                    return;
                }

                if (!isMountedRef.current) {
                    hunt.dispose();

                    return;
                }

                huntRef.current = hunt;
                setFound(0);
                setElapsedMs(0);
                setHint((shown) =>
                    // Already told to swipe, should that have come first.
                    shown ??
                    (mode === 'xr'
                        ? 'Kijk om je heen, loop naar een muts en tik erop.'
                        : 'Draai rond met je telefoon en tik op een muts.'),
                );
                setPhase({ kind: 'playing' });
            })
            .catch((error: unknown) => {
                console.warn(error);

                if (isMountedRef.current) {
                    setPhase({
                        kind: 'failed',
                        reason:
                            error instanceof ArStartError ? error.reason : 'failed',
                    });
                }
            });
    }, [mode]);

    const again = (): void => {
        huntRef.current?.restart();
        setFound(0);
        setElapsedMs(0);
        setPhase({ kind: 'playing' });
    };

    return (
        <div ref={rootRef} className="absolute inset-0 overflow-hidden">
            <div
                ref={stageRef}
                className={cn(
                    'absolute inset-0',
                    // The camera's picture, once it's there; the AR room is
                    // drawn by the browser, behind this screen.
                    isRunning && mode === 'camera' && 'bg-black',
                )}
            />
            <div
                ref={guideRef}
                hidden
                aria-hidden="true"
                className="pointer-events-none absolute z-10 size-12 drop-shadow-[3px_3px_0_var(--color-xmas-ink)]"
            >
                <svg viewBox="0 0 9 9" shapeRendering="crispEdges" className="size-full">
                    <path
                        fill="var(--color-xmas-gold)"
                        d="M0 3H4V0H5V1H6V2H7V3H8V4H9V5H8V6H7V7H6V8H5V9H4V6H0Z"
                    />
                </svg>
            </div>

            {isRunning && (
                <>
                    <PixelButton
                        variant="pine"
                        size="icon"
                        aria-label="Stoppen"
                        onClick={onQuit}
                        className="absolute top-[max(0.75rem,env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))] z-20"
                    >
                        <X aria-hidden="true" strokeWidth={3} strokeLinecap="square" />
                    </PixelButton>
                    <div className="pointer-events-none absolute top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 z-20 flex -translate-x-1/2 items-stretch border-2 border-xmas-ink bg-xmas-ink/80 font-terminal text-[24px] text-xmas-snow tabular-nums">
                        <p className="m-0 px-3 py-0.5">{duration(elapsedMs)}</p>
                        <p className="m-0 flex items-center gap-1.5 border-l-2 border-xmas-snow/20 px-3 py-0.5">
                            <PixelHat className="size-5" />
                            {number(found)}/{number(HATS)}
                        </p>
                    </div>
                </>
            )}

            {phase.kind === 'playing' && hint && (
                <p
                    role="status"
                    className="pointer-events-none absolute inset-x-4 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-20 m-0 mx-auto w-fit max-w-[32ch] border-2 border-xmas-ink bg-xmas-ink/80 px-4 py-2 text-center text-[22px] leading-tight text-xmas-snow"
                >
                    {hint}
                </p>
            )}

            {(phase.kind === 'intro' || phase.kind === 'starting') && (
                <Screen>
                    <Briefing mode={mode} bestMs={bestMs} />
                    <PixelButton
                        size="lg"
                        autoFocus
                        disabled={phase.kind === 'starting'}
                        onClick={start}
                        className="px-8 text-[clamp(13px,2vw,18px)]"
                    >
                        <Play aria-hidden="true" className="size-[1em] fill-current" />
                        {phase.kind === 'starting' ? 'CAMERA AAN...' : 'BEGINNEN'}
                    </PixelButton>
                    <PixelButton variant="pine" size="sm" onClick={onQuit}>
                        NAAR HET MENU
                    </PixelButton>
                </Screen>
            )}

            {phase.kind === 'failed' && (
                <Screen>
                    <Heading>DAT LUKTE NIET</Heading>
                    <p className="m-0 max-w-[36ch] text-xmas-mint">
                        {FAILURES[phase.reason]}
                    </p>
                    <div className="flex flex-wrap justify-center gap-3">
                        <PixelButton autoFocus onClick={start}>
                            OPNIEUW PROBEREN
                        </PixelButton>
                        <PixelButton variant="pine" onClick={onQuit}>
                            NAAR HET MENU
                        </PixelButton>
                    </div>
                </Screen>
            )}

            {phase.kind === 'finished' && (
                <Screen isOverTheRoom>
                    <Heading>ALLE MUTSEN!</Heading>
                    <p className="m-0 font-terminal text-[56px] leading-none text-xmas-gold tabular-nums">
                        {duration(phase.durationMs)}
                    </p>
                    <p className="m-0 max-w-[32ch] text-xmas-mint">
                        {phase.previousBestMs === null
                            ? 'Je eerste tijd in je eigen kamer.'
                            : phase.durationMs < phase.previousBestMs
                              ? `Nieuw record! Je vorige snelste was ${duration(phase.previousBestMs)}.`
                              : `Je snelste blijft ${duration(phase.previousBestMs)}.`}
                    </p>
                    <div className="flex flex-wrap justify-center gap-3">
                        <PixelButton autoFocus onClick={again}>
                            NOG EEN KEER
                        </PixelButton>
                        <PixelButton variant="pine" onClick={onQuit}>
                            NAAR HET MENU
                        </PixelButton>
                    </div>
                </Screen>
            )}
        </div>
    );
}

/**
 * A screen in the middle: over the night sky before the hunt, or, at its
 * end, over the room, which stays dimly in view.
 */
function Screen({
    isOverTheRoom = false,
    children,
}: {
    isOverTheRoom?: boolean;
    children: ReactNode;
}) {
    return (
        <div
            data-ar-ui
            className={cn(
                'absolute inset-0 z-30 flex overflow-y-auto px-4 py-8',
                isOverTheRoom && 'bg-xmas-ink/60',
            )}
        >
            <div className="m-auto flex w-full flex-col items-center gap-6 text-center">
                {children}
            </div>
        </div>
    );
}

function Heading({ children }: { children: ReactNode }) {
    return (
        <h2 className="m-0 font-pixel text-[clamp(18px,3.4vw,32px)] leading-tight font-normal text-xmas-snow text-shadow-pixel-lg">
            {children}
        </h2>
    );
}

/** What to do, how, and what the camera is used for. */
function Briefing({ mode, bestMs }: { mode: ArMode; bestMs: number | null }) {
    return (
        <div className="flex w-[min(520px,100%)] flex-col gap-4 border-4 border-xmas-ink bg-xmas-snow p-5 text-left text-xmas-cocoa shadow-pixel-lg">
            <div className="flex items-center gap-3">
                <PixelHat className="size-10 flex-none" />
                <h2 className="m-0 font-pixel text-[13px] leading-snug font-normal text-xmas-ink">
                    MUTSEN IN JE KAMER
                </h2>
            </div>
            <p className="m-0 text-[22px] leading-tight">
                {mode === 'xr'
                    ? `${number(HATS)} elfenmutsen zweven door je kamer. Kijk door je telefoon om je heen, loop ernaartoe en tik op een muts om hem te pakken.`
                    : `${number(HATS)} elfenmutsen zweven om je heen. Draai rond met je telefoon, kijk ook omhoog en omlaag, en tik op een muts om hem te pakken.`}{' '}
                De klok loopt zodra de mutsen er zijn. Een pijl wijst naar de
                dichtstbijzijnde.
            </p>
            <p className="m-0 border-t-2 border-dashed border-xmas-ink/30 pt-3 text-[20px] leading-tight">
                {mode === 'xr' && 'Let op waar je loopt. '}
                Je camera blijft op je telefoon: er wordt niets opgenomen of
                verstuurd.
            </p>
            {bestMs !== null && (
                <p className="m-0 text-[20px] leading-tight">
                    Je snelste tijd: <strong>{duration(bestMs)}</strong>
                </p>
            )}
        </div>
    );
}
