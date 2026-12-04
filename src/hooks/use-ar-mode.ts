import { useEffect, useState } from 'react';
import { useIsTouchDevice } from '@/hooks/use-touch-device';
import { arModeOf } from '@/lib/ar-hunt/support';
import type { ArMode } from '@/lib/ar-hunt/support';

/** Asked once a visit: the answer doesn't change. */
let asked: Promise<ArMode | null> | null = null;

/**
 * How this device can hunt the elf hats in your own room, if it can: only
 * a phone or a tablet, which you can hold up and walk round with. While
 * developing, a computer with a camera too, to try it on.
 */
export function useArMode(): ArMode | null {
    const isTouchDevice = useIsTouchDevice();
    const isWanted = isTouchDevice || import.meta.env.DEV;
    const [mode, setMode] = useState<ArMode | null>(null);

    useEffect(() => {
        if (!isWanted) {
            return;
        }

        let isCurrent = true;
        asked ??= arModeOf();
        void asked.then((answer) => {
            if (isCurrent) {
                setMode(answer);
            }
        });

        return () => {
            isCurrent = false;
        };
    }, [isWanted]);

    return isWanted ? mode : null;
}
