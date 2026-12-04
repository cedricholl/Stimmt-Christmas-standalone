import { Play } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { ClipPanel } from '@/components/clip-panel';
import type { ClipState } from '@/components/clip-panel';
import { ControlList, useWalkingControls } from '@/components/game-controls';
import { Menu, MenuBox } from '@/components/game-menu';
import type { MenuItem, MenuPage as Page } from '@/components/game-menu';
import { MenuPage } from '@/components/menu-page';
import { PixelButton } from '@/components/pixel-button';
import { PixelHat, PixelPhone } from '@/components/pixel-art';
import { useFullscreen } from '@/hooks/use-fullscreen';
import { useIsTouchDevice } from '@/hooks/use-touch-device';
import { useMediaQuery } from '@/hooks/use-media-query';
import { duration, number } from '@/lib/format';
import type { FinishedRun } from '@/lib/progress';
import { objectivesDone, useProgress } from '@/lib/progress';
import { setRecordingWanted, useRecordingWanted } from '@/lib/record-setting';
import { canRecordRuns } from '@/lib/run-recorder';
import { useSoundMuted } from '@/lib/sound-setting';
import { cn } from '@/lib/utils';

/** Why the mouse wasn't captured on the last try, if it wasn't. */
export type LockRefusal = 'notYet' | 'never' | null;

type OverlayProps = {
    label: string;
    /** A click beside what's on it: to play on, where that makes sense. */
    onBackdropClick?: () => void;
    children: ReactNode;
};

/** A screen over the office, which stays dimly in view behind it. */
function Overlay({ label, onBackdropClick, children }: OverlayProps) {
    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    onBackdropClick?.();
                }
            }}
            className={cn(
                'absolute inset-0 z-20 flex overflow-y-auto bg-xmas-ink/75 px-4 py-8',
                onBackdropClick && 'cursor-pointer',
            )}
        >
            {/* Clicks fall through this wrapper, to the backdrop: only what's
                on it stops them. */}
            <div className="pointer-events-none m-auto flex w-full flex-col items-center gap-6 text-center *:pointer-events-auto *:cursor-default">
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

/** Told under a menu when clicking didn't capture the mouse. */
function LockRefused({ refusal }: { refusal: LockRefusal }) {
    if (!refusal) {
        return null;
    }

    return (
        <p role="alert" className="m-0 max-w-[36ch] text-xmas-gold">
            {refusal === 'never'
                ? 'Deze game speel je met een muis en toetsenbord. Open hem op een computer.'
                : 'Dat lukte niet: de browser wacht even na Esc. Probeer het zo nog een keer.'}
        </p>
    );
}

/** Blocks lighting up one after the other, while the office loads. */
function LoadingBar() {
    return (
        <div
            aria-hidden="true"
            className="flex gap-1.5 border-4 border-xmas-ink bg-xmas-deep p-1.5"
        >
            {Array.from({ length: 10 }, (_, i) => (
                <div
                    key={i}
                    className="h-4 w-4 bg-xmas-pine motion-safe:animate-march"
                    style={{ animationDelay: `${i * 0.12}s` }}
                />
            ))}
        </div>
    );
}

type StartProps = {
    status: 'loading' | 'ready' | 'failed';
    hatsTotal: number;
    lockRefusal: LockRefusal;
    onStart: () => void;
    onRetry: () => void;
    onQuit: () => void;
};

/**
 * Before the first step: the office loading, or, once it has, what to do
 * and how, and a button to begin. The clock only starts once you do.
 */
export function StartScreen({
    status,
    hatsTotal,
    lockRefusal,
    onStart,
    onRetry,
    onQuit,
}: StartProps) {
    const walking = useWalkingControls();
    const isTouch = useIsTouchDevice();
    const isPortrait = useMediaQuery('(orientation: portrait)');

    if (status === 'loading') {
        return (
            <Overlay label="Kantoor laden">
                <Heading>KANTOOR LADEN</Heading>
                <LoadingBar />
                <p role="status" className="m-0 text-xmas-mint">
                    De lampjes gaan aan, de sneeuw valt...
                </p>
            </Overlay>
        );
    }

    if (status === 'failed') {
        return (
            <Overlay label="Het kantoor laadt niet">
                <Heading>HET KANTOOR LAADT NIET</Heading>
                <p className="m-0 max-w-[36ch] text-xmas-mint">
                    Er ging iets mis bij het laden. Probeer het nog een keer.
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                    <PixelButton autoFocus onClick={onRetry}>
                        OPNIEUW PROBEREN
                    </PixelButton>
                    <PixelButton variant="pine" onClick={onQuit}>
                        NAAR HET MENU
                    </PixelButton>
                </div>
            </Overlay>
        );
    }

    return (
        <Overlay label="De opdracht" onBackdropClick={onStart}>
            <div className="flex w-[min(520px,100%)] flex-col gap-4 border-4 border-xmas-ink bg-xmas-snow p-5 text-left text-xmas-cocoa shadow-pixel-lg">
                <div className="flex items-center gap-3">
                    <PixelHat className="size-10 flex-none" />
                    <h2 className="m-0 font-pixel text-[13px] leading-snug font-normal text-xmas-ink">
                        DE OPDRACHT
                    </h2>
                </div>
                <p className="m-0 text-[22px] leading-tight">
                    Vind alle {number(hatsTotal)} elfenmutsen in het kantoor,
                    zo snel als je kunt. De klok loopt zodra je begint, en
                    staat stil als je pauzeert. Sommige mutsen liggen onder
                    een bureau: daarvoor moet je bukken.
                </p>
                {canRecordRuns() && <RecordingChoice />}
                <ControlList controls={walking} />
                {isTouch && isPortrait && (
                    <p className="m-0 border-t-2 border-dashed border-xmas-ink/30 pt-3 text-[20px] leading-tight">
                        Tip: draai je telefoon een kwartslag, dan zie je meer.
                    </p>
                )}
            </div>
            <PixelButton
                size="lg"
                autoFocus
                onClick={onStart}
                className="px-8 text-[clamp(13px,2vw,18px)]"
            >
                <Play aria-hidden="true" className="size-[1em] fill-current" />
                BEGINNEN
            </PixelButton>
            <LockRefused refusal={lockRefusal} />
            <PixelButton variant="pine" size="sm" onClick={onQuit}>
                NAAR HET MENU
            </PixelButton>
        </Overlay>
    );
}

/**
 * Whether this run is recorded, chosen before it starts: on, you choose at
 * the end whether to keep the clip. Remembered for next time.
 */
function RecordingChoice() {
    const isWanted = useRecordingWanted();

    return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t-2 border-dashed border-xmas-ink/30 pt-3">
            <p className="m-0 flex flex-1 items-center gap-2 text-[20px] leading-tight">
                <span
                    aria-hidden="true"
                    className={cn(
                        'size-2.5 flex-none',
                        isWanted ? 'bg-xmas-berry' : 'bg-xmas-stone',
                    )}
                />
                {isWanted
                    ? 'Je run wordt opgenomen. Aan het eind kies je of je de clip bewaart.'
                    : 'Je run wordt niet opgenomen.'}
            </p>
            <PixelButton
                variant={isWanted ? 'snow' : 'holly'}
                size="sm"
                aria-pressed={isWanted}
                onClick={() => setRecordingWanted(!isWanted)}
            >
                {isWanted ? 'NIET OPNEMEN' : 'WEL OPNEMEN'}
            </PixelButton>
        </div>
    );
}

type PauseProps = {
    elapsedMs: number;
    hatsFound: number;
    hatsTotal: number;
    /** The old phone is in your hands: shown with the hats. */
    isCarryingPhone: boolean;
    lockRefusal: LockRefusal;
    onResume: () => void;
    onToggleSound: () => void;
    onRestart: () => void;
    onQuit: () => void;
};

/**
 * Esc: the clock stops and the pause menu shows, with where you are in the
 * hunt. VERDER, or a click beside the menu, plays on.
 */
export function PauseScreen({
    elapsedMs,
    hatsFound,
    hatsTotal,
    isCarryingPhone,
    lockRefusal,
    onResume,
    onToggleSound,
    onRestart,
    onQuit,
}: PauseProps) {
    const isMuted = useSoundMuted();
    const isTouch = useIsTouchDevice();
    const { isFullscreen, canGoFullscreen, toggleFullscreen } =
        useFullscreen();
    const [page, setPage] = useState<Page | null>(null);
    const [focusKey, setFocusKey] = useState<string | undefined>(undefined);
    const open = (next: Page) => () => {
        setFocusKey(next);
        setPage(next);
    };

    if (page) {
        return (
            <Overlay label="Pauze">
                <MenuPage page={page} onBack={() => setPage(null)} />
            </Overlay>
        );
    }

    const items: MenuItem[] = [
        { key: 'resume', label: 'VERDER', onSelect: onResume },
        { key: 'objectives', label: 'OPDRACHTEN', onSelect: open('objectives') },
        { key: 'controls', label: 'BESTURING', onSelect: open('controls') },
        {
            key: 'sound',
            label: 'GELUID',
            detail: isMuted ? 'UIT' : 'AAN',
            onSelect: onToggleSound,
        },
    ];

    if (canGoFullscreen) {
        items.push({
            key: 'fullscreen',
            label: isFullscreen ? 'VENSTER' : 'VOLLEDIG SCHERM',
            onSelect: toggleFullscreen,
        });
    }

    items.push(
        {
            key: 'restart',
            label: 'OPNIEUW BEGINNEN',
            detail: isTouch ? undefined : 'R',
            onSelect: onRestart,
        },
        { key: 'quit', label: 'NAAR HET MENU', onSelect: onQuit },
    );

    return (
        <Overlay label="Pauze" onBackdropClick={onResume}>
            <Heading>PAUZE</Heading>
            <p className="m-0 flex items-center gap-4 text-[26px] text-xmas-mint tabular-nums">
                <span>{duration(elapsedMs)}</span>
                <span className="flex items-center gap-1.5">
                    <PixelHat className="size-6" />
                    {number(hatsFound)}/{number(hatsTotal)}
                </span>
                {isCarryingPhone && (
                    <span aria-label="Je hebt de ouderwetse telefoon bij je">
                        <PixelPhone className="size-7" />
                    </span>
                )}
            </p>
            <MenuBox>
                <Menu items={items} label="Pauzemenu" focusKey={focusKey} />
            </MenuBox>
            <LockRefused refusal={lockRefusal} />
            <p className="m-0 text-lg text-xmas-mint/70">
                {isTouch ? 'Tik' : 'Klik'} naast het menu om verder te spelen.
            </p>
        </Overlay>
    );
}

type FinishProps = {
    run: FinishedRun;
    /** Beside the menu: the clip of the run, to save or throw away. */
    aside?: ReactNode;
    lockRefusal: LockRefusal;
    onWalkOn: () => void;
    onRestart: () => void;
    onQuit: () => void;
};

/**
 * Every elf hat found: your time, how it compares with your best, and what
 * next. Walking on is for the objectives still open; the clock has stopped.
 */
export function FinishScreen({
    run,
    aside,
    lockRefusal,
    onWalkOn,
    onRestart,
    onQuit,
}: FinishProps) {
    const progress = useProgress();
    const isTouch = useIsTouchDevice();
    const { done, total } = objectivesDone(progress);
    const [page, setPage] = useState<Page | null>(null);
    const [focusKey, setFocusKey] = useState<string | undefined>(undefined);
    const open = (next: Page) => () => {
        setFocusKey(next);
        setPage(next);
    };

    if (page) {
        return (
            <Overlay label="Alle elfenmutsen gevonden">
                <MenuPage
                    page={page}
                    highlightAt={run.at}
                    onBack={() => setPage(null)}
                />
            </Overlay>
        );
    }

    const items: MenuItem[] = [
        {
            key: 'restart',
            label: 'OPNIEUW SPELEN',
            detail: isTouch ? undefined : 'R',
            onSelect: onRestart,
        },
        {
            key: 'walkOn',
            label: 'VERDER RONDLOPEN',
            // The objectives still open, for which walking on is worth it.
            detail:
                done < total ? `${number(total - done)} OPEN` : undefined,
            onSelect: onWalkOn,
        },
        { key: 'leaderboard', label: 'RANGLIJST', onSelect: open('leaderboard') },
        { key: 'quit', label: 'NAAR HET MENU', onSelect: onQuit },
    ];

    return (
        <Overlay label="Alle elfenmutsen gevonden">
            <div className="flex gap-2" aria-hidden="true">
                {Array.from({ length: 3 }, (_, i) => (
                    <PixelHat
                        key={i}
                        className={cn('size-10', i === 1 && '-mt-3 size-12')}
                    />
                ))}
            </div>
            <Heading>ALLE MUTSEN GEVONDEN!</Heading>
            <p className="m-0 font-pixel text-[clamp(28px,6vw,56px)] leading-none text-xmas-gold tabular-nums">
                {duration(run.durationMs)}
            </p>
            <p className="m-0 max-w-[40ch] text-[24px] leading-tight text-xmas-mint">
                {verdict(run)}
            </p>
            <div className="flex w-full flex-wrap items-start justify-center gap-6">
                <MenuBox>
                    <Menu items={items} label="Klaar" focusKey={focusKey} />
                </MenuBox>
                {aside}
            </div>
            <LockRefused refusal={lockRefusal} />
        </Overlay>
    );
}

/**
 * How this run went against your earlier ones, and where it stands on the
 * leaderboard: the shared one once it has answered, this browser's before
 * that or without it.
 */
function verdict({ durationMs, rank, previousBestMs }: FinishedRun): string {
    if (previousBestMs === null) {
        return rank === null
            ? 'Net niet op de ranglijst. Lukt het nog sneller?'
            : 'Je eerste tijd staat op de ranglijst. Lukt het nog sneller?';
    }

    if (durationMs < previousBestMs) {
        const faster = duration(previousBestMs - durationMs);

        return rank === 1
            ? `Nieuw record! ${faster} sneller dan je vorige beste.`
            : `Persoonlijk record! ${faster} sneller dan je vorige beste.`;
    }

    if (rank !== null) {
        return `Plek ${number(rank)} op de ranglijst. Je record is ${duration(previousBestMs)}.`;
    }

    return `Net niet op de ranglijst. Je record is ${duration(previousBestMs)}.`;
}

type ClipPromptProps = {
    state: ClipState;
    onSave: () => void;
    onDiscard: () => void;
};

/**
 * On the way out of a run (starting over, or back to the menu) with a clip
 * you haven't saved or thrown away yet: one or the other, then on you go.
 */
export function ClipPrompt({ state, onSave, onDiscard }: ClipPromptProps) {
    return (
        <Overlay label="Clip van je run">
            <Heading>CLIP BEWAREN?</Heading>
            <ClipPanel
                state={state}
                saveLabel="OPSLAAN EN DOOR"
                discardLabel="WEGGOOIEN EN DOOR"
                onSave={onSave}
                onDiscard={onDiscard}
            />
        </Overlay>
    );
}
