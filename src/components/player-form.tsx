import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, Ref } from 'react';
import { MenuPanel } from '@/components/game-menu';
import { PixelButton } from '@/components/pixel-button';
import { registerPlayer } from '@/lib/player';
import { NAME_PART_MAX_LENGTH } from '@/lib/run-rules';
import type { RegisterResult } from '@/lib/player';

type Props = {
    /** Leave it out the first time, when there's no playing without a name. */
    onBack?: () => void;
    onDone: () => void;
};

/**
 * Your first and last name, before you play: your times go on the
 * leaderboard under it. A name entered on this browser before is refused,
 * and so is one with anything but letters, spaces, hyphens, apostrophes and
 * periods in it: each with why, under the fields.
 */
export function PlayerForm({ onBack, onDone }: Props) {
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [error, setError] = useState<string | null>(null);
    const errorId = useId();
    const firstNameRef = useRef<HTMLInputElement>(null);

    // After the panel's TERUG, which takes the focus when it appears.
    useEffect(() => {
        firstNameRef.current?.focus();
    }, []);

    const submit = (event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault();
        let result: RegisterResult;

        // Never a form that silently stops working, whatever goes wrong.
        try {
            result = registerPlayer(firstName, lastName);
        } catch {
            result = {
                ok: false,
                error: 'Opslaan lukte niet. Probeer het nog eens.',
            };
        }

        if (result.ok) {
            onDone();
        } else {
            setError(result.error);
        }
    };

    return (
        <MenuPanel title="WIE BEN JIJ?" onBack={onBack}>
            <form
                noValidate
                onSubmit={submit}
                className="flex flex-col gap-3 font-terminal text-xl leading-tight"
            >
                <p className="m-0">
                    Vul je naam in. Je tijden komen onder deze naam op de
                    ranglijst.
                </p>
                <NameField
                    label="Voornaam"
                    value={firstName}
                    autoComplete="given-name"
                    inputRef={firstNameRef}
                    errorId={error ? errorId : undefined}
                    onChange={(value) => {
                        setFirstName(value);
                        setError(null);
                    }}
                />
                <NameField
                    label="Achternaam"
                    value={lastName}
                    autoComplete="family-name"
                    errorId={error ? errorId : undefined}
                    onChange={(value) => {
                        setLastName(value);
                        setError(null);
                    }}
                />
                {error && (
                    <p
                        id={errorId}
                        role="alert"
                        className="m-0 border-l-4 border-xmas-berry pl-2 text-xmas-berry"
                    >
                        {error}
                    </p>
                )}
                <PixelButton type="submit" variant="berry" className="w-full">
                    OPSLAAN
                </PixelButton>
            </form>
        </MenuPanel>
    );
}

function NameField({
    label,
    value,
    autoComplete,
    inputRef,
    errorId,
    onChange,
}: {
    label: string;
    value: string;
    autoComplete: string;
    inputRef?: Ref<HTMLInputElement>;
    errorId?: string;
    onChange: (value: string) => void;
}) {
    return (
        <label className="flex flex-col gap-1">
            <span className="font-pixel text-[10px] leading-none">{label}</span>
            <input
                type="text"
                value={value}
                required
                maxLength={NAME_PART_MAX_LENGTH}
                ref={inputRef}
                autoComplete={autoComplete}
                spellCheck={false}
                aria-invalid={errorId ? true : undefined}
                aria-describedby={errorId}
                onChange={(event) => onChange(event.target.value)}
                className="h-11 border-3 border-xmas-ink bg-xmas-cream px-2 font-terminal text-2xl text-xmas-cocoa outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-xmas-gold aria-invalid:border-xmas-berry"
            />
        </label>
    );
}
