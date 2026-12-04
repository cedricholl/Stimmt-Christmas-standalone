import { useMediaQuery } from '@/hooks/use-media-query';

/**
 * A device whose main input is a finger: no mouse to hover with. A phone or a
 * tablet, but not a laptop with a touch screen, nor a narrow laptop window.
 */
export function useIsTouchDevice(): boolean {
    return useMediaQuery('(hover: none) and (pointer: coarse)');
}
