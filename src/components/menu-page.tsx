import { ElfHatLeaderboard } from '@/components/elf-hat-leaderboard';
import type { MenuPage as Page } from '@/components/game-menu';
import { GameControls } from '@/components/game-controls';
import { GameObjectives } from '@/components/game-objectives';

type Props = {
    page: Page;
    onBack: () => void;
    /** The run to pick out on the leaderboard, just finished. */
    highlightAt?: string | null;
    /** Offer to wipe your progress on the leaderboard. */
    canReset?: boolean;
};

/** A page any of the menus can open: the objectives, the leaderboard or the controls. */
export function MenuPage({ page, onBack, highlightAt, canReset }: Props) {
    switch (page) {
        case 'objectives':
            return <GameObjectives onBack={onBack} />;
        case 'leaderboard':
            return (
                <ElfHatLeaderboard
                    highlightAt={highlightAt}
                    canReset={canReset}
                    onBack={onBack}
                />
            );
        case 'controls':
            return <GameControls onBack={onBack} />;
    }
}
