import { ArrowDown, ArrowUp, CornerDownLeft } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Menu, MenuBox, MenuPanel } from '@/components/game-menu';
import type { MenuItem, MenuPage as Page } from '@/components/game-menu';
import { MenuPage } from '@/components/menu-page';
import { PlayerForm } from '@/components/player-form';
import { FairyLightString, PixelHat } from '@/components/pixel-art';
import { useArMode } from '@/hooks/use-ar-mode';
import { useFullscreen } from '@/hooks/use-fullscreen';
import { useIsTouchDevice } from '@/hooks/use-touch-device';
import { useArBestMs } from '@/lib/ar-best';
import type { ArMode } from '@/lib/ar-hunt/support';
import { duration, number } from '@/lib/format';
import { objectivesDone, useProgress } from '@/lib/progress';
import { setRecordingWanted, useRecordingWanted } from '@/lib/record-setting';
import { usePlayer } from '@/lib/player';
import { canRecordRuns } from '@/lib/run-recorder';
import { setSoundMuted, useSoundMuted } from '@/lib/sound-setting';

/**
 * The first thing you see: the name of the game over falling snow, what
 * it's about, and the main menu, once you've entered your name.
 */
export function TitleScreen({
    onPlay,
    onPlayAr,
}: {
    onPlay: () => void;
    /** The elf hats in your own room, through the camera: on a phone that can. */
    onPlayAr: (mode: ArMode) => void;
}) {
    const player = usePlayer();

    return (
        <div className="relative flex h-full flex-col items-center overflow-y-auto px-4 pt-16 pb-8">
            <FairyLightString />
            <div className="my-auto flex w-full flex-col items-center gap-8">
                <Logo />
                {player ? (
                    <MainMenu onPlay={onPlay} onPlayAr={onPlayAr} />
                ) : (
                    <PlayerForm onDone={() => {}} />
                )}
            </div>
        </div>
    );
}

function Logo() {
    return (
        <header className="flex flex-col items-center gap-4 text-center">
            <PixelHat className="size-14" />
            <h1 className="m-0 flex flex-col items-center gap-3 font-pixel leading-none font-normal">
                <span className="text-[clamp(14px,2.4vw,22px)] text-xmas-gold">
                    STIMMT
                </span>
                <span className="text-[clamp(28px,6.5vw,64px)] text-xmas-snow text-shadow-pixel-lg">
                    CHRISTMAS
                </span>
            </h1>
            <p className="m-0 max-w-[32ch] text-[clamp(20px,2.4vw,26px)] leading-tight text-xmas-mint">
                Kerstavond op kantoor. Acht elfenmutsen zijn zoek: vind ze zo
                snel als je kunt.
            </p>
        </header>
    );
}

function MainMenu({
    onPlay,
    onPlayAr,
}: {
    onPlay: () => void;
    onPlayAr: (mode: ArMode) => void;
}) {
    const progress = useProgress();
    const arMode = useArMode();
    const arBestMs = useArBestMs();
    const player = usePlayer();
    const isTouchDevice = useIsTouchDevice();
    const isMuted = useSoundMuted();
    const isRecordingWanted = useRecordingWanted();
    const { isFullscreen, canGoFullscreen, toggleFullscreen } =
        useFullscreen();
    const [page, setPage] = useState<Page | null>(null);
    /** Entering the name of someone else, who's going to play now. */
    const [isNewPlayer, setIsNewPlayer] = useState(false);
    /** The note that the hunt in your own room isn't ready yet. */
    const [isArNoticeOpen, setIsArNoticeOpen] = useState(false);
    /** The item to focus when the menu comes back: the page you were on. */
    const [focusKey, setFocusKey] = useState<string | undefined>(undefined);
    const { done, total } = objectivesDone(progress);
    const bestMs = progress.leaderboard[0]?.durationMs;
    const open = (next: Page) => () => {
        setFocusKey(next);
        setPage(next);
    };

    if (isNewPlayer) {
        const back = () => {
            setFocusKey('player');
            setIsNewPlayer(false);
        };

        return <PlayerForm onBack={back} onDone={back} />;
    }

    if (page) {
        return (
            <MenuPage page={page} canReset onBack={() => setPage(null)} />
        );
    }

    const items: MenuItem[] = [
        { key: 'play', label: 'SPELEN', onSelect: onPlay },
    ];

    if (isArNoticeOpen) {
        return (
            <MenuPanel
                title="IN ONTWIKKELING"
                onBack={() => {
                    setFocusKey('ar');
                    setIsArNoticeOpen(false);
                }}
            >
                <p className="m-0 font-terminal text-xl leading-tight">
                    Elfenmutsen zoeken in je eigen kamer is nog in
                    ontwikkeling. Binnenkort kun je het hier spelen!
                </p>
            </MenuPanel>
        );
    }

    if (arMode) {
        items.push({
            key: 'ar',
            label: 'IN JE KAMER',
            detail: arBestMs === null ? 'AR' : duration(arBestMs),
            // In development for now: the item says so instead of starting.
            // Back to `onSelect: () => onPlayAr(arMode)` once it's ready.
            isStruck: true,
            onSelect: () => {
                setFocusKey('ar');
                setIsArNoticeOpen(true);
            },
        });
    }

    items.push(
        {
            key: 'player',
            label: 'SPELER',
            detail: player?.firstName,
            onSelect: () => setIsNewPlayer(true),
        },
        {
            key: 'objectives',
            label: 'OPDRACHTEN',
            detail: `${number(done)}/${number(total)}`,
            onSelect: open('objectives'),
        },
        {
            key: 'leaderboard',
            label: 'RANGLIJST',
            detail: bestMs === undefined ? undefined : duration(bestMs),
            onSelect: open('leaderboard'),
        },
        { key: 'controls', label: 'BESTURING', onSelect: open('controls') },
        {
            key: 'sound',
            label: 'GELUID',
            detail: isMuted ? 'UIT' : 'AAN',
            onSelect: () => setSoundMuted(!isMuted),
        },
    );

    // Only where the browser can record a run at all.
    if (canRecordRuns()) {
        items.push({
            key: 'record',
            label: 'OPNEMEN',
            detail: isRecordingWanted ? 'AAN' : 'UIT',
            onSelect: () => setRecordingWanted(!isRecordingWanted),
        });
    }

    if (canGoFullscreen) {
        items.push({
            key: 'fullscreen',
            label: isFullscreen ? 'VENSTER' : 'VOLLEDIG SCHERM',
            onSelect: toggleFullscreen,
        });
    }

    return (
        <div className="flex w-full flex-col items-center gap-4">
            <MenuBox>
                <Menu items={items} label="Hoofdmenu" focusKey={focusKey} />
            </MenuBox>
            {/* How to choose with the keys: not on a phone, which has none. */}
            {!isTouchDevice && (
                <p
                    aria-hidden="true"
                    className="m-0 flex items-center gap-2 text-lg text-xmas-mint/70"
                >
                    <Key>
                        <ArrowUp className="size-3.5" strokeWidth={3} />
                    </Key>
                    <Key>
                        <ArrowDown className="size-3.5" strokeWidth={3} />
                    </Key>
                    kiezen
                    <Key>
                        <CornerDownLeft className="size-3.5" strokeWidth={3} />
                    </Key>
                    starten
                </p>
            )}
        </div>
    );
}

function Key({ children }: { children: ReactNode }) {
    return (
        <kbd className="inline-flex h-6 min-w-6 items-center justify-center border-2 border-b-4 border-xmas-ink bg-xmas-pine px-1 text-xmas-snow">
            {children}
        </kbd>
    );
}
