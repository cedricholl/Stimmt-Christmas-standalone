import type { ReactNode } from 'react';
import { Snowfall } from '@/components/snowfall';

/**
 * The night-green backdrop of the game, filling the window: falling snow and
 * faint CRT scanlines behind the screens, never over them, and the terminal
 * font for everything on them.
 */
export function PixelScene({
    isSnowing = true,
    children,
}: {
    /** Off while the office fills the window: no one would see it snow. */
    isSnowing?: boolean;
    children: ReactNode;
}) {
    return (
        <div className="relative h-full overflow-hidden bg-xmas-night font-terminal text-[22px] text-xmas-snow [-webkit-font-smoothing:none]">
            {isSnowing && <Snowfall />}
            <div
                aria-hidden="true"
                className="pointer-events-none fixed inset-0 z-0 bg-scanlines"
            />
            <main className="relative z-10 h-full">{children}</main>
        </div>
    );
}
