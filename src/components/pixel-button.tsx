import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import type { VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const pixelButtonVariants = cva(
    'inline-flex cursor-pointer items-center justify-center gap-2 border-3 border-xmas-ink font-pixel leading-none whitespace-nowrap no-underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-gold active:translate-y-0.5 active:shadow-[inset_0_3px_0_rgb(0_0_0/0.25)] disabled:cursor-not-allowed disabled:bg-xmas-stone disabled:text-xmas-snow disabled:active:translate-0 disabled:active:shadow-none',
    {
        variants: {
            variant: {
                berry: 'bg-xmas-berry text-xmas-snow hover:text-xmas-snow',
                holly: 'bg-xmas-holly text-xmas-snow hover:text-xmas-snow',
                gold: 'bg-xmas-gold text-xmas-cocoa hover:text-xmas-cocoa',
                snow: 'bg-xmas-snow text-xmas-cocoa hover:text-xmas-cocoa',
                cream: 'bg-xmas-cream text-xmas-berry hover:text-xmas-berry',
                pine: 'bg-xmas-pine text-xmas-snow hover:text-xmas-snow',
            },
            size: {
                sm: 'px-2 py-2 text-[8px]',
                md: 'px-3 py-2.5 text-xs',
                /** A square 44px button, as big as a finger needs. */
                icon: 'size-11 p-0 text-sm',
                lg: 'min-h-14 border-4 p-4 text-[13px] shadow-pixel-sm active:translate-[3px] active:shadow-none disabled:active:translate-0',
            },
        },
        defaultVariants: {
            variant: 'berry',
            size: 'md',
        },
    },
);

/**
 * The chunky square button of the game. Pass `asChild` to give a link the
 * same look. It presses in while it is held down; a large one, which stands on
 * a shadow, sinks into it instead.
 */
export function PixelButton({
    className,
    variant,
    size,
    asChild = false,
    ...props
}: ComponentProps<'button'> &
    VariantProps<typeof pixelButtonVariants> & { asChild?: boolean }) {
    const Component = asChild ? Slot : 'button';

    return (
        <Component
            className={cn(pixelButtonVariants({ variant, size }), className)}
            {...props}
        />
    );
}
