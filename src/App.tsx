import { useState } from 'react';
import { ArHunt } from '@/components/ar-hunt';
import { ErrorBoundary } from '@/components/error-boundary';
import { OfficeWalk } from '@/components/office-walk';
import { PixelScene } from '@/components/pixel-scene';
import { TitleScreen } from '@/components/title-screen';
import type { ArMode } from '@/lib/ar-hunt/support';

/** What fills the window: the menu, the office, or the hats in your own room. */
type Screen = { kind: 'title' } | { kind: 'office' } | { kind: 'ar'; mode: ArMode };

/**
 * The whole game, filling the window: the title screen with its menu, the
 * office, or the elf hats in your own room, through a phone's camera. Each
 * SPELEN or OPNIEUW SPELEN is a fresh run, with the hats hidden anew and
 * the clock back at zero. Should anything break, a screen
 * with a way back instead of a white page.
 */
export default function App() {
    const [screen, setScreen] = useState<Screen>({ kind: 'title' });
    /** Counts the runs, so a new one starts the office over from scratch. */
    const [run, setRun] = useState(0);
    const toTitle = () => setScreen({ kind: 'title' });

    return (
        <ErrorBoundary>
            <PixelScene isSnowing={screen.kind !== 'office'}>
                {screen.kind === 'office' ? (
                    <OfficeWalk
                        key={run}
                        onRestart={() => setRun((count) => count + 1)}
                        onQuit={toTitle}
                    />
                ) : screen.kind === 'ar' ? (
                    <ArHunt mode={screen.mode} onQuit={toTitle} />
                ) : (
                    <TitleScreen
                        onPlay={() => {
                            setRun((count) => count + 1);
                            setScreen({ kind: 'office' });
                        }}
                        onPlayAr={(mode) => setScreen({ kind: 'ar', mode })}
                    />
                )}
            </PixelScene>
        </ErrorBoundary>
    );
}
