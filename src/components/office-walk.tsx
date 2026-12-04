import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipPanel } from '@/components/clip-panel';
import type { ClipState } from '@/components/clip-panel';
import {
    ClipPrompt,
    FinishScreen,
    PauseScreen,
    StartScreen,
} from '@/components/game-screens';
import type { LockRefusal } from '@/components/game-screens';
import { PixelHat, PixelPhone } from '@/components/pixel-art';
import { TouchControls } from '@/components/touch-controls';
import { useIsTouchDevice } from '@/hooks/use-touch-device';
import { duration, number } from '@/lib/format';
import type { DartScore, DartsEvent } from '@/lib/office-game/darts';
import type { OfficeGame } from '@/lib/office-game/office-game';
import {
    recordDartsDone,
    recordHuntFinished,
    recordShibaFound,
    useProgress,
} from '@/lib/progress';
import type { FinishedRun } from '@/lib/progress';
import { isRecordingWanted } from '@/lib/record-setting';
import { createRunRecorder, releaseClip, saveClip } from '@/lib/run-recorder';
import type { RunRecorder } from '@/lib/run-recorder';
import { shareRun } from '@/lib/shared-leaderboard';
import { isSoundMuted } from '@/lib/sound-setting';
import { cn } from '@/lib/utils';
import type { DartsReward } from '@/types';

/** The office plan, drawn in Sweet Home 3D. Replace the file to change the map. */
const MAP_URL = `${import.meta.env.BASE_URL}maps/stimmt-office.sh3d`;

type Status = 'loading' | 'ready' | 'failed';

/** How the hints say what to do: with the mouse and keys, or on a touch screen. */
type Words = {
    /** Followed by "om hem te pakken". */
    lookAt: string;
    crouch: string;
    leaveTheLine: string;
    toTheLine: string;
    takeDarts: string;
    holdToThrow: string;
    aimAndThrow: string;
    /** After "Gooi vanaf de werplijn …:". */
    stepUpToTheLine: string;
};

const MOUSE_WORDS: Words = {
    lookAt: 'kijk ernaar en klik',
    crouch: 'Druk op C om te bukken',
    leaveTheLine: 'Weglopen: klik met rechts, of loop met WASD.',
    toTheLine:
        'Klik met rechts om bij de werplijn te gaan staan, en klik daar om de pijltjes te pakken.',
    takeDarts: 'Klik om je pijltjes te pakken.',
    holdToThrow:
        'Houd de muisknop ingedrukt en laat los in het groen om te gooien.',
    aimAndThrow:
        'Mik, houd de muisknop ingedrukt en laat los in het groen om te gooien.',
    stepUpToTheLine: 'klik met rechts op de mat',
};

const TOUCH_WORDS: Words = {
    lookAt: 'richt erop en tik',
    crouch: 'Tik op de bukknop',
    leaveTheLine: 'Weglopen: tik op WEG, of loop weg met de stick.',
    toTheLine:
        'Loop naar de mat en tik op WERPLIJN om bij de werplijn te gaan staan, en tik daar om de pijltjes te pakken.',
    takeDarts: 'Tik om je pijltjes te pakken.',
    holdToThrow: 'Houd GOOI ingedrukt en laat los in het groen om te gooien.',
    aimAndThrow:
        'Mik, houd GOOI ingedrukt en laat los in het groen om te gooien.',
    stepUpToTheLine: 'tik bij de mat op WERPLIJN',
};

/** How long (ms) a hint stays on screen. */
const HINT_DURATION = 5000;

/**
 * A hint on screen, by what it's about: a newer one about the same replaces
 * it, one about something else waits its turn, so none is lost when two
 * things happen at once.
 */
type Hint = {
    about: 'passage' | 'hats' | 'shiba' | 'darts';
    text: string;
};
/** How often (ms) the timer on screen catches up with the game's. */
const TIMER_TICK = 100;
/**
 * Set for this tab once the page was reloaded because the game's code
 * couldn't be fetched (see `reloadForNewVersion`).
 */
const RELOADED_FOR_GAME_KEY = 'stimmt-christmas-reloaded-for-game';

type Props = {
    /** OPNIEUW SPELEN: a new run, the office built again from scratch. */
    onRestart: () => void;
    /** NAAR HET MENU: back to the title screen. */
    onQuit: () => void;
};

/**
 * One run through the office in first person, filling the window. three.js
 * and the map load only once this mounts, so the title screen stays light.
 * A click captures the mouse; Esc lets it go and shows the pause menu, and
 * the last elf hat shows your time. On a touch screen, controls on screen
 * take the mouse and keyboard's place, and a button on it pauses.
 */
export function OfficeWalk({ onRestart, onQuit }: Props) {
    const { shibaReward, dartsReward } = useProgress();
    /**
     * Played with a finger: the controls on screen, in place of the mouse
     * and keyboard. Decided as the run starts, which the game is built for.
     */
    const isTouchDevice = useIsTouchDevice();
    const [isTouch] = useState(isTouchDevice);
    const words = isTouch ? TOUCH_WORDS : MOUSE_WORDS;
    const containerRef = useRef<HTMLDivElement>(null);
    const gameRef = useRef<OfficeGame | null>(null);
    const [status, setStatus] = useState<Status>('loading');
    const [isLocked, setIsLocked] = useState(false);
    /**
     * The browser wouldn't capture the mouse on the last click: not yet
     * (right after Esc), or never (a phone or a tablet).
     */
    const [lockRefusal, setLockRefusal] = useState<LockRefusal>(null);
    const [hasStarted, setHasStarted] = useState(false);
    const [hints, setHints] = useState<Hint[]>([]);
    const hint = hints[0] ?? null;
    const [elapsedMs, setElapsedMs] = useState(0);
    const [hatsFound, setHatsFound] = useState(0);
    const [hatsTotal, setHatsTotal] = useState(0);
    /**
     * You picked up the old phone and haven't put it back yet: it shows by
     * the clock. Never before you've found it; each run starts without it.
     */
    const [isCarryingPhone, setIsCarryingPhone] = useState(false);
    /** This run, once you've found every hat; null while still hunting. */
    const [finishedRun, setFinishedRun] = useState<FinishedRun | null>(null);
    /** The finish screen is up: until you walk on, or start over. */
    const [isFinishShown, setIsFinishShown] = useState(false);
    /** Standing at the throwing line, where you can't walk until you leave it. */
    const [isAtTheLine, setIsAtTheLine] = useState(false);
    /** This round's darts so far, for the scoreboard at the line. */
    const [dartsRound, setDartsRound] = useState<DartScore[]>([]);
    /** The part of the dartboard under the crosshair, holding a dart. */
    const [aimedAt, setAimedAt] = useState<string | null>(null);
    /** On a touch screen, for its buttons: crouched, the line in reach, darts in hand. */
    const [isCrouching, setIsCrouching] = useState(false);
    const [isLineInReach, setIsLineInReach] = useState(false);
    const [dartsHeld, setDartsHeld] = useState(0);
    /**
     * The rounds in a row so far, from the line, that beat the score for the
     * darts objective: for the scoreboard, and kept in a ref for the game.
     */
    const [goodRounds, setGoodRounds] = useState<number[]>([]);
    const goodRoundsRef = useRef<number[]>([]);
    /**
     * The clip of this run: recorded from the first step to the last hat,
     * without the pauses. Kept in a ref too, for the game's callbacks and
     * for leaving, which can't wait for a render.
     */
    const [clipState, setClipStateNow] = useState<ClipState>({
        status: 'none',
    });
    const clipRef = useRef<ClipState>({ status: 'none' });
    const setClipState = useCallback((next: ClipState): void => {
        clipRef.current = next;
        setClipStateNow(next);
    }, []);
    const recorderRef = useRef<RunRecorder | null>(null);
    /** What's on screen over the view, for the clip to draw the same. */
    const hudRef = useRef({ hatsFound: 0, hatsTotal: 0, isCarryingPhone: false });
    /**
     * Starting over or going back to the menu, waiting for you to save or
     * throw away the clip first.
     */
    const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(
        null,
    );
    // The game is started once; it reads the rewards as they are when
    // something happens, not as they were then.
    const shibaRewardRef = useRef(shibaReward);
    const dartsRewardRef = useRef(dartsReward);

    useEffect(() => {
        shibaRewardRef.current = shibaReward;
        dartsRewardRef.current = dartsReward;
    }, [shibaReward, dartsReward]);

    const showHint = useCallback(
        (next: Hint): void =>
            setHints((queue) => [
                ...queue.filter(({ about }) => about !== next.about),
                next,
            ]),
        [],
    );

    // The shiba and the darts are ticked off on this browser the first time
    // you do them; after that, the shiba only barks.
    const claimShiba = useCallback((): void => {
        if (shibaRewardRef.current.isClaimed) {
            return;
        }

        recordShibaFound();
        showHint({
            about: 'shiba',
            text: 'Woef! Verborgen opdracht voltooid: je hebt de shiba gevonden.',
        });
    }, [showHint]);

    const claimDarts = useCallback((): void => {
        if (dartsRewardRef.current.isClaimed) {
            return;
        }

        recordDartsDone();
    }, []);

    /**
     * The game's code couldn't be fetched, even after reloading once for a
     * new version: trying again needs the page anew, as the browser keeps
     * a module that failed to load as failed.
     */
    const isGameCodeMissingRef = useRef(false);

    /** Whether this run is recorded: decided once, at its first step. */
    const isRecordingDecidedRef = useRef(false);

    /**
     * The first step of the run: if you chose to record it, recording
     * starts, with the game's sound, and from then on every frame drawn goes
     * into the clip as well.
     */
    const startRecording = useCallback((): void => {
        const game = gameRef.current;

        if (!game || isRecordingDecidedRef.current) {
            return;
        }

        isRecordingDecidedRef.current = true;

        if (!isRecordingWanted()) {
            return;
        }

        const recorder = createRunRecorder(game.recordingSound());

        if (!recorder) {
            return;
        }

        recorderRef.current = recorder;
        game.onFrameDrawn((view) =>
            recorder.drawFrame(view, {
                elapsedMs: game.elapsedMs(),
                ...hudRef.current,
            }),
        );
        setClipState({ status: 'recording' });
    }, [setClipState]);

    /** The run is over, or being left: the clip is made, to save or not. */
    const finishRecording = useCallback((): void => {
        const recorder = recorderRef.current;

        if (!recorder || clipRef.current.status !== 'recording') {
            return;
        }

        gameRef.current?.onFrameDrawn(null);
        setClipState({ status: 'making' });
        void recorder.finish().then((clip) => {
            if (!clip) {
                setClipState({ status: 'none' });

                return;
            }

            // Left before it was ready: no one to show it to.
            if (clipRef.current.status !== 'making') {
                releaseClip(clip);

                return;
            }

            setClipState({ status: 'ready', clip, decision: 'undecided' });
        });
    }, [setClipState]);

    useEffect(() => {
        const container = containerRef.current;
        let isCancelled = false;
        /** Stops building the office once no one waits for it. */
        const loading = new AbortController();

        if (!container) {
            return;
        }

        // Fetched alongside the game's code, not once it's come. Asked again
        // each time, so a changed map shows at once; an unchanged one costs
        // only a quick "not modified".
        const mapRequest = fetch(MAP_URL, {
            cache: 'no-cache',
            signal: loading.signal,
        });
        // Should the code not come, that's the error to show, not this one.
        mapRequest.catch(() => {});

        import('@/lib/office-game/office-game')
            .then(
                (game) => {
                    forgetReloadForNewVersion();

                    return game;
                },
                (error: unknown) => {
                    // The page goes away to load the new version: nothing
                    // more to do here, nor an error to show meanwhile.
                    if (!isCancelled && reloadForNewVersion()) {
                        return new Promise<never>(() => {});
                    }

                    isGameCodeMissingRef.current = true;
                    throw error;
                },
            )
            .then(({ startOfficeGame }) =>
                // Gone already (StrictMode's trial mount, or straight back
                // to the menu): no office built for no one, with its own
                // canvas, graphics and listeners alongside the real one.
                isCancelled
                    ? new Promise<never>(() => {})
                    : startOfficeGame(container, mapRequest, {
                        onLockChange: (locked) => {
                            setIsLocked(locked);

                            if (locked) {
                                setHasStarted(true);
                                setLockRefusal(null);
                                startRecording();
                                recorderRef.current?.resume();
                            } else {
                                recorderRef.current?.pause();
                            }
                        },
                        onLockRefused: (isUnsupported) =>
                            setLockRefusal(isUnsupported ? 'never' : 'notYet'),
                        // Shown like a map that wouldn't load: try again builds
                        // the office anew.
                        onGraphicsLost: () => setStatus('failed'),
                        onSecretPassage: (event) => {
                            if (event === 'phoneFound' || event === 'phonePlaced') {
                                const isCarrying = event === 'phoneFound';
                                hudRef.current.isCarryingPhone = isCarrying;
                                setIsCarryingPhone(isCarrying);
                            }

                            showHint({
                                about: 'passage',
                                text: {
                                    phoneNear: `Een ouderwetse telefoon? ${capitalized(words.lookAt)} om hem op te pakken.`,
                                    phoneNearUnderneath: `Ligt daar een ouderwetse telefoon onder? ${words.crouch}, ${words.lookAt} om hem op te pakken.`,
                                    phoneFound:
                                        'Je hebt een ouderwetse telefoon gevonden. Waar zou die thuishoren?',
                                    phonePlaced:
                                        'Tring tring! Daar gaat iets open...',
                                }[event],
                            });
                        },
                        onElfHatNear: (isUnderneath) =>
                            showHint({
                                about: 'hats',
                                text: isUnderneath
                                    ? `Er ligt een elfenmuts onder een tafel of bureau. ${words.crouch}, ${words.lookAt} om hem te pakken.`
                                    : `Een elfenmuts! ${capitalized(words.lookAt)} om hem te pakken.`,
                            }),
                        onDarts: (event) => {
                            const reward = dartsRewardRef.current;

                            if (event.kind === 'toTheLine') {
                                setIsAtTheLine(true);
                                setDartsHeld(event.holding);
                            }

                            if (event.kind === 'taken') {
                                setDartsHeld(event.holding);
                            }

                            if (event.kind === 'thrown') {
                                setDartsHeld((held) => Math.max(held - 1, 0));
                            }

                            if (event.kind === 'offTheLine') {
                                setIsAtTheLine(false);
                            }

                            if (event.kind === 'aim') {
                                setAimedAt(event.label);

                                return;
                            }

                            if (event.kind === 'taken' && event.isNewRound) {
                                setDartsRound([]);
                            }

                            if (event.kind === 'thrown') {
                                setDartsRound((round) => [...round, event.score]);
                            }

                            // A round that doesn't beat the score, or isn't all
                            // from the line, starts the rounds in a row again.
                            if (event.kind === 'thrown' && event.isRoundOver) {
                                goodRoundsRef.current =
                                    event.counts && event.total > reward.scoreToBeat
                                        ? [
                                              ...goodRoundsRef.current,
                                              event.total,
                                          ].slice(-reward.roundsInARow)
                                        : [];
                                setGoodRounds(goodRoundsRef.current);
                            }

                            const text = dartsText(
                                event,
                                reward,
                                goodRoundsRef.current.length,
                                words,
                            );

                            if (text) {
                                showHint({ about: 'darts', text });
                            }

                            if (
                                event.kind === 'thrown' &&
                                event.isRoundOver &&
                                goodRoundsRef.current.length === reward.roundsInARow
                            ) {
                                claimDarts();
                            }
                        },
                        onLineInReach: setIsLineInReach,
                        onCrouchChange: setIsCrouching,
                        onShibaClicked: () => {
                            showHint({ about: 'shiba', text: 'Woef!' });
                            claimShiba();
                        },
                        onElfHatFound: (found, total, timeMs) => {
                            hudRef.current.hatsFound = found;
                            setHatsFound(found);

                            // Your time comes with the last hat, not asked of
                            // the game afterwards.
                            if (found === total) {
                                setHints((queue) =>
                                    queue.filter(({ about }) => about !== 'hats'),
                                );
                                setElapsedMs(timeMs);
                                const run = recordHuntFinished(timeMs);
                                setFinishedRun(run);
                                // Where it stands among everyone's, once the
                                // shared leaderboard answers.
                                shareRun(run).then((place) => {
                                    if (place) {
                                        setFinishedRun((shown) =>
                                            shown?.at === run.at
                                                ? { ...shown, ...place }
                                                : shown,
                                        );
                                    }
                                });
                                setIsFinishShown(true);
                                finishRecording();
                                // The finish screen takes the mouse back, so
                                // you can choose what's next.
                                gameRef.current?.release();

                                return;
                            }

                            showHint({
                                about: 'hats',
                                text:
                                    `Elfenmuts gevonden! ${number(found)} van ${number(total)}.` +
                                    (found === 1
                                        ? ' Vind ze allemaal, zo snel als je kunt.'
                                        : ''),
                            });
                        },
                      }, loading.signal, isTouch),
            )
            .then((game) => {
                if (isCancelled) {
                    game.dispose();

                    return;
                }

                gameRef.current = game;
                hudRef.current.hatsTotal = game.elfHatsTotal;
                setHatsTotal(game.elfHatsTotal);
                setStatus('ready');
            })
            .catch((error: unknown) => {
                // Stopped on purpose, on the way out: not a failure.
                if (isCancelled) {
                    return;
                }

                console.error('The office could not be loaded.', error);
                setStatus('failed');
            });

        return () => {
            isCancelled = true;
            loading.abort();
            gameRef.current?.dispose();
            gameRef.current = null;
        };
    }, [
        showHint,
        claimShiba,
        claimDarts,
        startRecording,
        finishRecording,
        isTouch,
        words,
    ]);

    // Gone (back to the menu, a new run): an unsaved clip goes with it, and
    // one just saved once its download has had time to read it.
    useEffect(
        () => () => {
            const clip = clipRef.current;

            if (clip.status === 'ready' && clip.decision !== 'discarded') {
                releaseClip(clip.clip, { wasSaved: clip.decision === 'saved' });
            }

            if (clip.status === 'recording') {
                void recorderRef.current?.finish().then((made) => {
                    if (made) {
                        releaseClip(made);
                    }
                });
            }

            clipRef.current = { status: 'none' };
        },
        [],
    );

    // Leaving while the clip was still being made, and none came of it.
    useEffect(() => {
        if (pendingLeave && clipState.status === 'none') {
            pendingLeave();
        }
    }, [pendingLeave, clipState]);

    useEffect(() => {
        if (status !== 'ready' || finishedRun !== null) {
            return;
        }

        const interval = window.setInterval(
            () => setElapsedMs(gameRef.current?.elapsedMs() ?? 0),
            TIMER_TICK,
        );

        return () => window.clearInterval(interval);
    }, [status, finishedRun]);

    useEffect(() => {
        if (!hint) {
            return;
        }

        const timeout = window.setTimeout(
            () => setHints((queue) => queue.slice(1)),
            HINT_DURATION,
        );

        return () => window.clearTimeout(timeout);
    }, [hint]);

    const play = (): void => {
        // On a phone, the first step fills the screen, where the browser
        // can: the address bar and the like take a lot of a small one.
        if (
            isTouch &&
            !hasStarted &&
            document.fullscreenEnabled &&
            !document.fullscreenElement
        ) {
            document.documentElement.requestFullscreen().catch(() => {});
        }

        gameRef.current?.lock();
    };
    const isPlaying = status === 'ready' && isLocked;

    /**
     * Starting over or back to the menu: first the clip, if there is one
     * you haven't saved or thrown away, then on.
     */
    const leave = (action: () => void): void => {
        finishRecording();
        const clip = clipRef.current;

        if (
            clip.status === 'making' ||
            (clip.status === 'ready' && clip.decision === 'undecided')
        ) {
            // The mouse back, to choose (R while walking leaves captured).
            gameRef.current?.release();
            setPendingLeave(() => action);

            return;
        }

        action();
    };
    const restart = (): void => leave(onRestart);
    const quit = (): void => leave(onQuit);

    /**
     * R starts over: while walking, paused or at the finish. Not before the
     * run has started, nor while you choose what to do with the clip.
     */
    const canRestartWithR = status === 'ready' && hasStarted && !pendingLeave;
    const restartRef = useRef(restart);

    useEffect(() => {
        restartRef.current = restart;
    });

    useEffect(() => {
        if (!canRestartWithR) {
            return;
        }

        const onKeyDown = (event: KeyboardEvent): void => {
            if (
                // Only a key really pressed, not one a script made up.
                !event.isTrusted ||
                event.code !== 'KeyR' ||
                event.repeat ||
                // Cmd+R or Ctrl+R still reloads the page.
                event.metaKey ||
                event.ctrlKey ||
                event.altKey
            ) {
                return;
            }

            event.preventDefault();
            restartRef.current();
        };

        document.addEventListener('keydown', onKeyDown);

        return () => document.removeEventListener('keydown', onKeyDown);
    }, [canRestartWithR]);

    const saveTheClip = (): void => {
        const clip = clipRef.current;

        if (clip.status === 'ready' && clip.decision === 'undecided') {
            saveClip(clip.clip);
            setClipState({ ...clip, decision: 'saved' });
        }
    };
    const discardTheClip = (): void => {
        const clip = clipRef.current;

        if (clip.status === 'ready' && clip.decision === 'undecided') {
            releaseClip(clip.clip);
            setClipState({ ...clip, decision: 'discarded' });
        }
    };

    return (
        <div className="absolute inset-0 overflow-hidden bg-[#0a1128]">
            <div ref={containerRef} className="size-full" />

            {/* A warm, dark edge round the view, as by firelight. */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(42,20,6,0.55)_100%)]"
            />

            {isPlaying && (
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-1/2 size-1.5 -translate-1/2 bg-xmas-snow shadow-[0_0_0_2px_var(--color-xmas-ink)]"
                />
            )}

            {/* What a dart would hit, right under the crosshair. */}
            {isPlaying && aimedAt && (
                <p className="pointer-events-none absolute top-1/2 left-1/2 mt-4 -translate-x-1/2 border-2 border-xmas-ink bg-xmas-ink/80 px-2 font-pixel text-[clamp(9px,1.3vw,12px)] leading-loose text-xmas-gold">
                    {aimedAt}
                </p>
            )}

            {/* The clock and the hats so far, while you play, and the old
                phone while you carry it. */}
            {isPlaying && (
                <div className="pointer-events-none absolute top-3 left-1/2 flex -translate-x-1/2 items-stretch border-2 border-xmas-ink bg-xmas-ink/80 font-terminal text-[clamp(18px,2.2vw,24px)] text-xmas-snow tabular-nums">
                    {clipState.status === 'recording' && (
                        <p
                            aria-label="Je run wordt opgenomen"
                            className="m-0 flex items-center gap-1.5 border-r-2 border-xmas-snow/20 pr-2.5 pl-3 text-xmas-berry"
                        >
                            <span
                                aria-hidden="true"
                                className="size-2.5 bg-current motion-safe:animate-blink"
                            />
                            REC
                        </p>
                    )}
                    <p
                        aria-label="Tijd"
                        className={cn(
                            'm-0 px-3 py-0.5',
                            finishedRun && 'text-xmas-gold',
                        )}
                    >
                        {duration(elapsedMs)}
                    </p>
                    <p
                        aria-label="Elfenmutsen gevonden"
                        className="m-0 flex items-center gap-1.5 border-l-2 border-xmas-snow/20 px-3 py-0.5"
                    >
                        <PixelHat className="size-5" />
                        {number(hatsFound)}/{number(hatsTotal)}
                    </p>
                    {isCarryingPhone && (
                        <p
                            aria-label="Je hebt de ouderwetse telefoon bij je"
                            className="m-0 flex items-center border-l-2 border-xmas-snow/20 px-2.5 py-0.5"
                        >
                            <PixelPhone className="size-6" />
                        </p>
                    )}
                </div>
            )}

            {/* All the while you're at the throwing line: the round so far,
                and how to leave it (there, the walk keys don't walk). In a
                corner, clear of the board you aim at and of the clock. */}
            {isPlaying && isAtTheLine && (
                <div className="pointer-events-none absolute top-3 left-3 flex max-w-[calc(100%-1.5rem)] justify-start">
                    <div className="flex flex-col items-center gap-1.5 border-2 border-xmas-ink bg-xmas-ink/80 px-4 py-2 text-center">
                        <span className="font-pixel text-[clamp(9px,1.4vw,12px)] leading-relaxed text-xmas-gold">
                            WERPLIJN
                        </span>
                        <div className="flex items-stretch gap-2">
                            {[0, 1, 2].map((i) => {
                                const score = dartsRound[i];

                                return (
                                    <div
                                        key={i}
                                        className="flex min-w-14 flex-col items-center border-2 border-xmas-snow/30 px-2 py-0.5"
                                    >
                                        <span className="font-pixel text-[clamp(8px,1.2vw,11px)] leading-loose text-xmas-gold">
                                            {score ? shortScore(score) : '-'}
                                        </span>
                                        <span className="font-terminal text-[clamp(15px,2vw,20px)] text-xmas-snow tabular-nums">
                                            {score ? number(score.points) : ''}
                                        </span>
                                    </div>
                                );
                            })}
                            <div className="flex min-w-16 flex-col items-center justify-center px-2">
                                <span className="font-terminal text-[clamp(13px,1.6vw,16px)] text-xmas-snow/70">
                                    Totaal
                                </span>
                                <span className="font-terminal text-[clamp(18px,2.4vw,24px)] text-xmas-snow tabular-nums">
                                    {number(
                                        dartsRound.reduce(
                                            (sum, { points }) => sum + points,
                                            0,
                                        ),
                                    )}
                                </span>
                            </div>
                        </div>
                        {isDartsRewardOpen(dartsReward) && (
                            <>
                                <span className="font-terminal text-[clamp(15px,2vw,20px)] text-xmas-gold">
                                    {dartsGoal(dartsReward)}
                                </span>
                                <span
                                    aria-label="Goede beurten op rij"
                                    className="flex items-center gap-1.5 font-terminal text-[clamp(15px,2vw,20px)] text-xmas-snow"
                                >
                                    Op rij:
                                    {Array.from(
                                        { length: dartsReward.roundsInARow },
                                        (_, i) => (
                                            <span
                                                key={i}
                                                className={cn(
                                                    'min-w-9 border-2 px-1 tabular-nums',
                                                    i < goodRounds.length
                                                        ? 'border-xmas-holly bg-xmas-holly text-xmas-snow'
                                                        : 'border-xmas-snow/30 text-xmas-snow/50',
                                                )}
                                            >
                                                {i < goodRounds.length
                                                    ? number(goodRounds[i])
                                                    : '-'}
                                            </span>
                                        ),
                                    )}
                                </span>
                            </>
                        )}
                        <span className="font-terminal text-[clamp(15px,2vw,20px)] text-xmas-snow">
                            {words.leaveTheLine}
                        </span>
                    </div>
                </div>
            )}

            {isPlaying && isTouch && gameRef.current && (
                <TouchControls
                    controls={gameRef.current.touch}
                    isCrouching={isCrouching}
                    isLineInReach={isLineInReach}
                    isAtTheLine={isAtTheLine}
                    isHoldingDarts={dartsHeld > 0}
                    onPause={() => gameRef.current?.release()}
                />
            )}

            {/* On a touch screen, up under the clock, clear of the thumbs. */}
            {hint && (
                <div
                    role="status"
                    className={cn(
                        'pointer-events-none absolute inset-x-0 z-10 flex justify-center px-4',
                        isTouch ? 'top-14' : 'bottom-6',
                    )}
                >
                    <p className="border-2 border-xmas-ink bg-xmas-ink/80 px-4 py-2 text-center font-terminal text-[clamp(16px,2.2vw,22px)] text-xmas-snow">
                        {hint.text}
                    </p>
                </div>
            )}

            {pendingLeave ? (
                <ClipPrompt
                    state={clipState}
                    onSave={() => {
                        saveTheClip();
                        pendingLeave();
                    }}
                    onDiscard={() => {
                        discardTheClip();
                        pendingLeave();
                    }}
                />
            ) : status !== 'ready' || !hasStarted ? (
                <StartScreen
                    status={status}
                    hatsTotal={hatsTotal}
                    lockRefusal={lockRefusal}
                    onStart={play}
                    onRetry={() =>
                        isGameCodeMissingRef.current
                            ? window.location.reload()
                            : onRestart()
                    }
                    onQuit={onQuit}
                />
            ) : finishedRun && isFinishShown ? (
                !isLocked && (
                    <FinishScreen
                        run={finishedRun}
                        lockRefusal={lockRefusal}
                        aside={
                            <ClipPanel
                                state={clipState}
                                onSave={saveTheClip}
                                onDiscard={discardTheClip}
                            />
                        }
                        onWalkOn={() => {
                            setIsFinishShown(false);
                            play();
                        }}
                        onRestart={restart}
                        onQuit={quit}
                    />
                )
            ) : (
                !isLocked && (
                    <PauseScreen
                        elapsedMs={elapsedMs}
                        hatsFound={hatsFound}
                        hatsTotal={hatsTotal}
                        isCarryingPhone={isCarryingPhone}
                        lockRefusal={lockRefusal}
                        onResume={play}
                        onToggleSound={() =>
                            gameRef.current?.setMuted(!isSoundMuted())
                        }
                        onRestart={restart}
                        onQuit={quit}
                    />
                )
            )}
        </div>
    );
}

/**
 * The game's code couldn't be fetched: most likely this tab was open across
 * a new version going live, and asks for a file that's gone. Reloads the page
 * once, for the new version, and says whether it did: not again if that's
 * already been tried (or can't be remembered), so a game that really can't
 * load shows its error rather than reloading forever.
 */
function reloadForNewVersion(): boolean {
    try {
        if (sessionStorage.getItem(RELOADED_FOR_GAME_KEY) !== null) {
            return false;
        }

        sessionStorage.setItem(RELOADED_FOR_GAME_KEY, '1');
    } catch {
        return false;
    }

    window.location.reload();

    return true;
}

/** The game's code came: a later new version may reload the page again. */
function forgetReloadForNewVersion(): void {
    try {
        sessionStorage.removeItem(RELOADED_FOR_GAME_KEY);
    } catch {
        // Nothing remembered, nothing to forget.
    }
}

/** What a dart scored, as said in darts. */
function scoreText({ ring, segment, points }: DartScore): string {
    switch (ring) {
        case 'bullseye':
            return `Bullseye! ${number(points)} punten.`;
        case 'bull':
            return `Bull, ${number(points)} punten.`;
        case 'treble':
            return `Triple ${number(segment)}, ${number(points)} punten.`;
        case 'double':
            return `Dubbel ${number(segment)}, ${number(points)} punten.`;
        case 'single':
            return `${number(points)} punten.`;
        case 'miss':
            return 'Mis!';
    }
}

/** A dart's score as a dart player writes it: T20, D16, 5, BULL, MIS. */
function shortScore({ ring, segment }: DartScore): string {
    switch (ring) {
        case 'bullseye':
            return 'BULLSEYE';
        case 'bull':
            return 'BULL';
        case 'treble':
            return `T${segment}`;
        case 'double':
            return `D${segment}`;
        case 'single':
            return `${segment}`;
        case 'miss':
            return 'MIS';
    }
}

/** Whether the darts objective is still to do. */
function isDartsRewardOpen(reward: DartsReward): boolean {
    return !reward.isClaimed;
}

/** The darts objective's goal: this many rounds in a row above that score. */
function dartsGoal(reward: DartsReward): string {
    return `${number(reward.roundsInARow)} keer op rij meer dan ${number(reward.scoreToBeat)} punten`;
}

/**
 * The hint for the darts: the board found, at the throwing line, darts
 * taken, or a throw, with what the rounds need for the objective (this many
 * good ones in a row so far); none on stepping off the line, or for what
 * you aim at (that's under the crosshair).
 */
function dartsText(
    event: DartsEvent,
    reward: DartsReward,
    goodRounds: number,
    words: Words,
): string | null {
    const forTokens = dartsGoal(reward);
    const takeThem = words.takeDarts;

    switch (event.kind) {
        case 'nearBoard':
            return `Een dartbord! ${words.toTheLine}`;
        case 'toTheLine': {
            const atTheLine =
                event.holding === 0
                    ? `Je staat bij de werplijn. ${takeThem}`
                    : 'Je staat bij de werplijn.';

            return isDartsRewardOpen(reward)
                ? `${atTheLine} Gooi ${forTokens}.`
                : `${atTheLine} ${words.holdToThrow}`;
        }
        case 'offTheLine':
        case 'aim':
            return null;
        case 'taken':
            return `Je hebt ${number(event.holding)} ${event.holding === 1 ? 'pijltje' : 'pijltjes'}. ${words.aimAndThrow}`;
        case 'thrown': {
            if (!event.isRoundOver) {
                return scoreText(event.score);
            }

            const total = `${scoreText(event.score)} Totaal: ${number(event.total)} punten.`;

            if (!isDartsRewardOpen(reward)) {
                return `${total} ${takeThem}`;
            }

            if (!event.counts) {
                return `${total} Gooi vanaf de werplijn ${forTokens}: ${words.stepUpToTheLine}.`;
            }

            if (goodRounds === reward.roundsInARow) {
                return `${total} ${number(goodRounds)} keer op rij! Opdracht voltooid.`;
            }

            return goodRounds > 0
                ? `${total} Goed! ${number(goodRounds)} van de ${number(reward.roundsInARow)} op rij. ${takeThem}`
                : `${total} Niet genoeg, je begint weer bij 0. ${takeThem}`;
        }
    }
}

/** `text` with a capital first letter, to start a sentence with. */
function capitalized(text: string): string {
    return text.charAt(0).toUpperCase() + text.slice(1);
}
