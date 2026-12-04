import { Check, Lightbulb } from 'lucide-react';
import { useId, useState } from 'react';
import { MenuPanel } from '@/components/game-menu';
import { PixelButton } from '@/components/pixel-button';
import { number } from '@/lib/format';
import { objectivesDone, useProgress } from '@/lib/progress';
import { cn } from '@/lib/utils';


type Objective = {
    text: string;
    /** A hidden objective, not done yet: what to do isn't told. */
    isHidden?: boolean;
    /** A nudge towards a hidden objective, behind a button, until it's done. */
    hint?: string;
    isClaimed: boolean;
};

/**
 * What there is to do in the game, as a page of a menu: each
 * objective, ticked off once you've done it on this browser, and how many
 * you've done. The shiba is a hidden objective: listed, so you know it's
 * there, but what to do is only shown once you've done it; until then, HINT
 * gives you a vague nudge.
 */
export function GameObjectives({ onBack }: { onBack: () => void }) {
    const progress = useProgress();
    const { elfHatReward, shibaReward, dartsReward } = progress;
    const objectives: Objective[] = [
        { text: 'Vind alle elfenmutsen', ...elfHatReward },
        {
            text: shibaReward.isClaimed
                ? 'Verborgen opdracht: de shiba gevonden'
                : 'Verborgen opdracht: ???',
            isHidden: !shibaReward.isClaimed,
            hint: shibaReward.isClaimed
                ? undefined
                : 'Niet elke "collega" zit achter een bureau.',
            ...shibaReward,
        },
        {
            text: `Gooi met darts ${number(dartsReward.roundsInARow)} keer op rij meer dan ${number(dartsReward.scoreToBeat)} punten`,
            ...dartsReward,
        },
    ];
    const { done } = objectivesDone(progress);

    return (
        <MenuPanel title="OPDRACHTEN" onBack={onBack}>
            <ul className="m-0 flex list-none flex-col gap-2 p-0 font-terminal text-lg leading-tight">
                {objectives.map(({ text, hint, isClaimed, isHidden }) => (
                    <li key={text} className="flex items-start gap-2">
                        <span
                            className={cn(
                                'mt-0.5 flex size-4 flex-none items-center justify-center border-2 border-xmas-ink',
                                isClaimed && 'bg-xmas-holly text-xmas-snow',
                            )}
                        >
                            {isClaimed && (
                                <Check
                                    aria-hidden="true"
                                    strokeWidth={4}
                                    strokeLinecap="square"
                                    className="size-3"
                                />
                            )}
                        </span>
                        <div className="flex-1">
                            <span
                                className={cn(
                                    isClaimed && 'text-xmas-cocoa/60',
                                    isHidden && 'italic',
                                )}
                            >
                                {text}
                                <span className="sr-only">
                                    {isClaimed ? ', voltooid' : ', nog te doen'}
                                </span>
                            </span>
                            {hint && <ObjectiveHint hint={hint} />}
                        </div>
                        {isClaimed && (
                            <span
                                aria-hidden="true"
                                className="text-base text-xmas-holly"
                            >
                                Voltooid
                            </span>
                        )}
                    </li>
                ))}
            </ul>

            <p className="mt-2 flex justify-between gap-2 border-t-2 border-dashed border-xmas-ink/30 pt-1 font-terminal text-lg">
                <span>Voltooid</span>
                <span>
                    {number(done)} van {number(objectives.length)}
                </span>
            </p>
        </MenuPanel>
    );
}

/**
 * A hint under an objective, hidden behind its HINT button so it doesn't
 * give the objective away to whoever just wants to look.
 */
function ObjectiveHint({ hint }: { hint: string }) {
    const [isShown, setIsShown] = useState(false);
    const hintId = useId();

    return (
        <div className="mt-1">
            <PixelButton
                variant="gold"
                size="sm"
                aria-expanded={isShown}
                aria-controls={hintId}
                onClick={() => setIsShown((wasShown) => !wasShown)}
            >
                <Lightbulb
                    aria-hidden="true"
                    strokeWidth={3}
                    strokeLinecap="square"
                    className="size-3"
                />
                {isShown ? 'HINT VERBERGEN' : 'HINT'}
            </PixelButton>
            <p
                id={hintId}
                hidden={!isShown}
                className="mt-1 border-l-2 border-xmas-gold pl-2 text-base leading-tight"
            >
                {hint}
            </p>
        </div>
    );
}
