/**
 * Whether the system asks for reduced motion. Every animation in the game
 * checks it and then shows its end state straight away, or nothing at all.
 */
export function prefersReducedMotion(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
