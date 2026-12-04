import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { PixelButton } from '@/components/pixel-button';

/**
 * Everything this game keeps on the browser: progress and times
 * (`lib/progress`), the names (`lib/player`), the recording setting
 * (`lib/record-setting`), the sound setting (`lib/sound-setting`), under
 * its name now and the one older versions used, and the runs not yet sent
 * to the shared leaderboard (`lib/shared-leaderboard`).
 */
const SAVED_KEYS = [
    'stimmt-christmas-game',
    'stimmt-christmas-players',
    'stimmt-christmas-record-runs',
    'stimmt-christmas-muted',
    'office-game-muted',
    'stimmt-christmas-unsent-runs',
];

/** Wipes what this game keeps on the browser, and starts it again. */
function wipeAndReload(): void {
    for (const key of SAVED_KEYS) {
        try {
            window.localStorage.removeItem(key);
        } catch {
            // Blocked storage: nothing was kept there.
        }
    }

    window.location.reload();
}

type Props = { children: ReactNode };

type State = { hasFailed: boolean };

/**
 * Catches anything that breaks while the game is drawn, so there's never
 * just a white screen: instead, a way back that doesn't need the browser's
 * developer tools, wiping what the game kept if that's what broke it.
 */
export class ErrorBoundary extends Component<Props, State> {
    state: State = { hasFailed: false };

    static getDerivedStateFromError(): State {
        return { hasFailed: true };
    }

    componentDidCatch(error: unknown, info: ErrorInfo): void {
        console.error('The game broke.', error, info.componentStack);
    }

    render() {
        return this.state.hasFailed ? <Crashed /> : this.props.children;
    }
}

/**
 * The screen after the game broke: on its own, without the snow or the
 * menus, in case it was one of those that broke.
 */
function Crashed() {
    return (
        <div className="flex h-full items-center justify-center overflow-y-auto bg-xmas-night px-4 py-8 font-terminal text-[22px] text-xmas-snow [-webkit-font-smoothing:none]">
            <section
                role="alert"
                aria-label="Er ging iets mis"
                className="flex w-[min(440px,100%)] flex-col border-4 border-xmas-ink bg-xmas-snow text-xmas-cocoa shadow-pixel-lg"
            >
                <h2 className="m-0 border-b-4 border-xmas-ink bg-xmas-berry px-4 py-3 font-pixel text-[12px] leading-none text-xmas-snow">
                    OEPS, VASTGELOPEN
                </h2>
                <div className="flex flex-col gap-2 px-4 py-3 text-xl leading-tight">
                    <p className="m-0">
                        Er ging iets mis en de game liep vast. Vaak komt dat
                        door opgeslagen gegevens die niet kloppen.
                    </p>
                    <p className="m-0">
                        Wis wat de game op deze browser bewaart (tijden,
                        opdrachten, namen en instellingen) en begin opnieuw.
                    </p>
                </div>
                <div className="flex flex-col gap-2 border-t-2 border-dashed border-xmas-ink/30 px-4 py-3">
                    <PixelButton
                        variant="berry"
                        autoFocus
                        onClick={wipeAndReload}
                        className="w-full"
                    >
                        WISSEN EN OPNIEUW
                    </PixelButton>
                    <PixelButton
                        variant="snow"
                        onClick={() => window.location.reload()}
                        className="w-full"
                    >
                        OPNIEUW LADEN
                    </PixelButton>
                </div>
            </section>
        </div>
    );
}
