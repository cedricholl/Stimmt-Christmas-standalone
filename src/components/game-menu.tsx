import { ArrowLeft, Play } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { PixelButton } from '@/components/pixel-button';
import { cn } from '@/lib/utils';

export type MenuItem = {
    key: string;
    label: string;
    /** Shown at the right: a count, a best time, on or off; cut short if it's long. */
    detail?: string;
    /** Crossed out: there, but not ready yet. Still chosen, to say so. */
    isStruck?: boolean;
    onSelect: () => void;
};

type MenuProps = {
    items: MenuItem[];
    /** What the menu is, for a screen reader: "Hoofdmenu". */
    label: string;
    /**
     * The item that has the focus when the menu appears: the first one, or
     * the one you came back from, so Enter goes on where you were.
     */
    focusKey?: string;
};

/**
 * A game menu: one item under the other, the chosen one in gold with a
 * blinking arrow before it. The arrow keys and the mouse both choose, so
 * there's only ever one lit; Enter or a click picks it.
 */
export function Menu({ items, label, focusKey }: MenuProps) {
    const buttons = useRef(new Map<string, HTMLButtonElement>());
    const firstKey = items[0]?.key;

    // On appearing, and when sent to another item: not on every render, which
    // would pull the focus back while you're choosing.
    useEffect(() => {
        const key = focusKey ?? firstKey;

        if (key) {
            buttons.current.get(key)?.focus({ preventScroll: true });
        }
    }, [focusKey, firstKey]);

    const move = (event: KeyboardEvent<HTMLElement>): void => {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];

        if (!step) {
            return;
        }

        event.preventDefault();
        const inOrder = items
            .map(({ key }) => buttons.current.get(key))
            .filter((button) => button !== undefined);
        const at = inOrder.indexOf(document.activeElement as HTMLButtonElement);
        const next =
            at === -1
                ? step === 1
                    ? 0
                    : inOrder.length - 1
                : (at + step + inOrder.length) % inOrder.length;

        inOrder[next]?.focus();
    };

    return (
        <nav aria-label={label} onKeyDown={move}>
            <ul className="m-0 flex list-none flex-col p-0">
                {items.map(({ key, label: itemLabel, detail, isStruck, onSelect }) => (
                    <li key={key}>
                        <button
                            type="button"
                            ref={(button) => {
                                if (button) {
                                    buttons.current.set(key, button);
                                } else {
                                    buttons.current.delete(key);
                                }
                            }}
                            onClick={onSelect}
                            onMouseEnter={(event) =>
                                event.currentTarget.focus({
                                    preventScroll: true,
                                })
                            }
                            className="group flex h-12 w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-3 text-left font-pixel text-[clamp(11px,1.5vw,15px)] leading-none text-xmas-snow outline-none focus:bg-xmas-ink/70 focus:text-xmas-gold"
                        >
                            <Play
                                aria-hidden="true"
                                className="size-[1em] flex-none fill-current opacity-0 group-focus:opacity-100 motion-safe:group-focus:animate-blink"
                            />
                            <span
                                className={cn(
                                    'flex-1 whitespace-nowrap',
                                    isStruck &&
                                        'line-through decoration-2 opacity-60 group-focus:opacity-100',
                                )}
                            >
                                {itemLabel}
                            </span>
                            {detail && (
                                <span
                                    className={cn(
                                        'min-w-0 truncate font-terminal text-[clamp(18px,2.2vw,24px)] leading-none text-xmas-mint group-focus:text-xmas-gold',
                                        isStruck && 'opacity-60 group-focus:opacity-100',
                                    )}
                                >
                                    {detail}
                                </span>
                            )}
                        </button>
                    </li>
                ))}
            </ul>
        </nav>
    );
}

/** The dark box a menu sits in, with a pixel shadow. */
export function MenuBox({
    children,
    className,
}: {
    children: ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'w-[min(420px,100%)] border-4 border-xmas-ink bg-xmas-deep/90 p-2 shadow-pixel-lg',
                className,
            )}
        >
            {children}
        </div>
    );
}

type PanelProps = {
    title: string;
    /** Leave it out for a page you can't go back from: then there's no TERUG. */
    onBack?: () => void;
    className?: string;
    children: ReactNode;
};

/**
 * A page of a menu: the objectives, the leaderboard or the controls, on a
 * snow-white card. TERUG, or Esc, goes back to the menu it came from.
 * Without `onBack` there's no going back: the page has to be done first.
 */
export function MenuPanel({ title, onBack, className, children }: PanelProps) {
    const onBackRef = useRef(onBack);

    useEffect(() => {
        onBackRef.current = onBack;
    }, [onBack]);

    useEffect(() => {
        const onKeyDown = (event: globalThis.KeyboardEvent): void => {
            if (event.key === 'Escape' && onBackRef.current) {
                event.preventDefault();
                onBackRef.current();
            }
        };

        document.addEventListener('keydown', onKeyDown);

        return () => document.removeEventListener('keydown', onKeyDown);
    }, []);

    return (
        <section
            aria-label={title}
            className={cn(
                'flex max-h-full w-[min(440px,100%)] flex-col border-4 border-xmas-ink bg-xmas-snow text-xmas-cocoa shadow-pixel-lg',
                className,
            )}
        >
            <h2 className="m-0 border-b-4 border-xmas-ink bg-xmas-gold px-4 py-3 font-pixel text-[12px] leading-none text-xmas-ink">
                {title}
            </h2>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                {children}
            </div>
            {onBack && (
                <div className="border-t-2 border-dashed border-xmas-ink/30 px-4 py-3">
                    <PixelButton
                        variant="pine"
                        autoFocus
                        onClick={onBack}
                        className="w-full"
                    >
                        <ArrowLeft
                            aria-hidden="true"
                            strokeWidth={3}
                            strokeLinecap="square"
                            className="size-3"
                        />
                        TERUG
                    </PixelButton>
                </div>
            )}
        </section>
    );
}

/** Which page of a menu is open, if one is: they're the same everywhere. */
export type MenuPage = 'objectives' | 'leaderboard' | 'controls';
