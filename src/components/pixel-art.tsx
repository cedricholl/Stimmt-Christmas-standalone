import { HAT_PIXELS, PHONE_PIXELS } from '@/lib/pixels';
import type { Pixels } from '@/lib/pixels';
import { cn } from '@/lib/utils';

/** Pixel art from `lib/pixels`, crisp at any size. */
function PixelArt({ pixels, className }: { pixels: Pixels; className?: string }) {
    return (
        <svg
            aria-hidden="true"
            viewBox="0 0 12 12"
            shapeRendering="crispEdges"
            className={cn('size-6', className)}
        >
            {pixels.map(({ fill, d, opacity }) => (
                <path key={d} fill={fill} d={d} opacity={opacity} />
            ))}
        </svg>
    );
}

/**
 * An elf hat, drawn in pixels as it is in the office: green felt, a red
 * band and a gold bell on its tip, leaning over.
 */
export function PixelHat({ className }: { className?: string }) {
    return <PixelArt pixels={HAT_PIXELS} className={className} />;
}

/**
 * The old rotary phone, drawn in pixels as it is in the office: red
 * bakelite, its handset on the cradle and a cream dial.
 */
export function PixelPhone({ className }: { className?: string }) {
    return <PixelArt pixels={PHONE_PIXELS} className={className} />;
}

/** Bulb colours along the string, over and over. */
const BULBS = ['#c8392e', '#e7b744', '#3f8f5a', '#7fb3d5', '#f4ecd8'];

/**
 * A string of fairy lights along the top of the screen, twinkling one after
 * the other; still for anyone who asks the system for reduced motion.
 */
export function FairyLightString({ className }: { className?: string }) {
    return (
        <div
            aria-hidden="true"
            className={cn(
                'pointer-events-none absolute inset-x-0 top-0 h-9 overflow-hidden',
                className,
            )}
        >
            <div className="absolute inset-x-0 top-2 h-0.5 bg-xmas-ink" />
            <div className="flex justify-center gap-7">
                {Array.from({ length: 80 }, (_, i) => (
                    <div
                        key={i}
                        className="flex flex-none flex-col items-center pt-2"
                        // Every other bulb hangs a little lower, as on a
                        // string that sags between them.
                        style={{ marginTop: i % 2 ? 6 : 0 }}
                    >
                        <div className="h-1 w-1 bg-xmas-ink" />
                        <div className="h-1.5 w-1.5 bg-xmas-bark" />
                        <div
                            className="h-3 w-2.5 motion-safe:animate-twinkle"
                            style={{
                                backgroundColor: BULBS[i % BULBS.length],
                                boxShadow: `0 0 8px ${BULBS[i % BULBS.length]}`,
                                animationDelay: `${(i * 0.37) % 2.4}s`,
                            }}
                        />
                    </div>
                ))}
            </div>
        </div>
    );
}
