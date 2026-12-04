import { useState } from 'react';
import { MenuPanel } from '@/components/game-menu';
import { PixelButton } from '@/components/pixel-button';
import { duration, number, shortDate } from '@/lib/format';
import { usePlayer } from '@/lib/player';
import { hasProgress, resetProgress, useProgress } from '@/lib/progress';
import { useSharedLeaderboard } from '@/lib/shared-leaderboard';
import { cn } from '@/lib/utils';

type Props = {
    /** The run you just finished, picked out by when it was run. */
    highlightAt?: string | null;
    /** Offer to wipe every time, objective and name: on the title screen only. */
    canReset?: boolean;
    onBack: () => void;
};

/**
 * The fastest runs finding every elf hat, as a page of a menu: everyone's,
 * from the shared leaderboard, or this browser's where that can't be
 * reached. The run you just finished is highlighted.
 */
export function ElfHatLeaderboard({
    highlightAt = null,
    canReset = false,
    onBack,
}: Props) {
    const progress = useProgress();
    const player = usePlayer();
    const shared = useSharedLeaderboard();
    const isShared = shared.status === 'shared';
    const leaderboard = isShared ? shared.leaderboard : progress.leaderboard;

    return (
        <MenuPanel title="RANGLIJST ELFENMUTSEN" onBack={onBack}>
            {shared.status !== 'loading' && (
                <p className="m-0 mb-2 font-terminal text-lg leading-tight text-xmas-dust">
                    {isShared ? 'Tijden van iedereen.' : 'Tijden op deze browser.'}
                </p>
            )}
            {shared.status === 'loading' ? (
                <p className="m-0 font-terminal text-xl leading-tight">
                    Ranglijst ophalen…
                </p>
            ) : leaderboard.length === 0 ? (
                <p className="m-0 font-terminal text-xl leading-tight">
                    Nog geen tijden. Vind alle elfenmutsen om op de ranglijst
                    te komen.
                </p>
            ) : (
                <ol className="m-0 flex list-none flex-col p-0 font-terminal text-xl leading-tight">
                    {leaderboard.map((entry, index) => (
                        <li
                            key={entry.id ?? entry.at}
                            className={cn(
                                'flex gap-2 px-1',
                                index === 0 && 'text-xmas-berry',
                                entry.at === highlightAt && 'bg-xmas-gold/60',
                            )}
                        >
                            <span className="w-7 text-right">
                                {number(index + 1)}.
                            </span>
                            <span className="flex-1 truncate">
                                {entry.name ?? shortDate(entry.at)}
                                {entry.at === highlightAt && ' (net)'}
                            </span>
                            {entry.name && (
                                <span className="text-xmas-dust">
                                    {shortDate(entry.at)}
                                </span>
                            )}
                            <span className="tabular-nums">
                                {duration(entry.durationMs)}
                            </span>
                        </li>
                    ))}
                </ol>
            )}

            {canReset && (hasProgress(progress) || player !== null) && (
                <ResetProgress isShared={isShared} />
            )}
        </MenuPanel>
    );
}

/**
 * Wipes every time, objective and name on this browser, after asking: for
 * whoever wants to start over, or hands the laptop on. With the names gone,
 * the title screen asks for one again. The shared leaderboard keeps its
 * times: they're everyone's.
 */
function ResetProgress({ isShared }: { isShared: boolean }) {
    const [isAsking, setIsAsking] = useState(false);

    return (
        <div className="mt-3 border-t-2 border-dashed border-xmas-ink/30 pt-3">
            {isAsking ? (
                <div className="flex flex-col gap-2">
                    <p className="m-0 font-terminal text-xl leading-tight">
                        {isShared
                            ? 'Alle tijden, opdrachten en namen op deze browser wissen? De gedeelde ranglijst blijft staan. Dat kan niet ongedaan worden.'
                            : 'Alle tijden, opdrachten en namen wissen? Dat kan niet ongedaan worden.'}
                    </p>
                    <div className="flex gap-2">
                        <PixelButton
                            variant="berry"
                            size="sm"
                            autoFocus
                            onClick={() => {
                                resetProgress();
                                setIsAsking(false);
                            }}
                        >
                            JA, WISSEN
                        </PixelButton>
                        <PixelButton
                            variant="snow"
                            size="sm"
                            onClick={() => setIsAsking(false)}
                        >
                            NEE
                        </PixelButton>
                    </div>
                </div>
            ) : (
                <PixelButton
                    variant="snow"
                    size="sm"
                    onClick={() => setIsAsking(true)}
                >
                    VOORTGANG WISSEN
                </PixelButton>
            )}
        </div>
    );
}
