import { MenuPanel } from '@/components/game-menu';
import { useIsTouchDevice } from '@/hooks/use-touch-device';

export type Control = {
    /** The keys or mouse buttons that do it; any one of them works. */
    keys: string[];
    action: string;
};

/** Walking around the office. Keep in step with `lib/office-game`. */
export const WALKING: Control[] = [
    { keys: ['WASD', 'Pijltjes'], action: 'Lopen' },
    { keys: ['Muis'], action: 'Rondkijken' },
    { keys: ['Klikken'], action: 'Iets pakken waar je naar kijkt' },
    {
        keys: ['Klik vasthouden'],
        action: 'Een deur dichttrekken waar je naar kijkt',
    },
    { keys: ['Shift'], action: 'Rennen (ingedrukt houden)' },
    { keys: ['Spatie'], action: 'Springen' },
    { keys: ['C'], action: 'Bukken of weer opstaan' },
    { keys: ['M'], action: 'Geluid aan of uit' },
    { keys: ['R'], action: 'Opnieuw beginnen' },
    { keys: ['Esc'], action: 'Pauze' },
];

/** At the dartboard. */
const DARTS: Control[] = [
    { keys: ['Rechts klikken'], action: 'Naar de werplijn' },
    { keys: ['Klikken'], action: 'Je pijltjes pakken' },
    {
        keys: ['Ingedrukt houden'],
        action: 'Kracht opbouwen, laat los in het groen om te gooien',
    },
    { keys: ['Rechts klikken', 'WASD'], action: 'Weglopen' },
];

/** Walking around the office on a touch screen: see `touch-controls`. */
export const TOUCH_WALKING: Control[] = [
    { keys: ['Links slepen'], action: 'Lopen, tot aan de rand: rennen' },
    { keys: ['Rechts slepen'], action: 'Rondkijken' },
    { keys: ['Tikken'], action: 'Iets pakken waar je naar kijkt' },
    {
        keys: ['PAK'],
        action: 'Ingedrukt houden: een deur dichttrekken waar je naar kijkt',
    },
    { keys: ['Pijl omhoog'], action: 'Springen' },
    { keys: ['Pijlen omlaag'], action: 'Bukken of weer opstaan' },
    { keys: ['Pauzeknop'], action: 'Pauze' },
];

/** At the dartboard, on a touch screen. */
const TOUCH_DARTS: Control[] = [
    { keys: ['WERPLIJN'], action: 'Naar de werplijn' },
    { keys: ['Tikken'], action: 'Je pijltjes pakken' },
    {
        keys: ['GOOI'],
        action: 'Ingedrukt houden om kracht op te bouwen, laat los in het groen om te gooien',
    },
    { keys: ['WEG', 'Lopen'], action: 'Weglopen' },
];

/** How you walk round the office, on this device: by keys and mouse, or by touch. */
export function useWalkingControls(): Control[] {
    return useIsTouchDevice() ? TOUCH_WALKING : WALKING;
}

/**
 * How you move in the game, as a page of a menu: every key and mouse
 * button, or every control on a touch screen, and what it does at the
 * dartboard.
 */
export function GameControls({ onBack }: { onBack: () => void }) {
    const isTouch = useIsTouchDevice();

    return (
        <MenuPanel title="BESTURING" onBack={onBack}>
            <ControlList controls={isTouch ? TOUCH_WALKING : WALKING} />
            <h3 className="mt-3 mb-1 font-pixel text-[9px] leading-loose text-xmas-ink">
                BIJ HET DARTBORD
            </h3>
            <ControlList controls={isTouch ? TOUCH_DARTS : DARTS} />
        </MenuPanel>
    );
}

export function ControlList({ controls }: { controls: Control[] }) {
    return (
        <dl className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 font-terminal text-lg leading-tight">
            {controls.map(({ keys, action }) => (
                <div key={action} className="contents">
                    <dt className="flex flex-wrap gap-1">
                        {keys.map((key, index) => (
                            <span key={key} className="flex items-center gap-1">
                                {index > 0 && (
                                    <span className="text-xmas-stone">of</span>
                                )}
                                <kbd className="min-w-7 border-2 border-b-4 border-xmas-ink bg-xmas-cream px-1.5 text-center font-terminal text-base leading-snug text-xmas-ink">
                                    {key}
                                </kbd>
                            </span>
                        ))}
                    </dt>
                    <dd className="m-0">{action}</dd>
                </div>
            ))}
        </dl>
    );
}
