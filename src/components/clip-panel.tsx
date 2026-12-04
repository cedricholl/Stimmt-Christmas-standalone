import { Download, Trash2 } from 'lucide-react';
import { PixelButton } from '@/components/pixel-button';
import { clipSize } from '@/lib/run-recorder';
import type { Clip } from '@/lib/run-recorder';
import { cn } from '@/lib/utils';

/** Where a run's clip is: none, being made, or made and saved, thrown away or neither yet. */
export type ClipState =
    | { status: 'none' }
    | { status: 'recording' }
    | { status: 'making' }
    | {
          status: 'ready';
          clip: Clip;
          decision: 'undecided' | 'saved' | 'discarded';
      };

type Props = {
    state: ClipState;
    onSave: () => void;
    onDiscard: () => void;
    /** What the buttons say: on the way out, they go on as well. */
    saveLabel?: string;
    discardLabel?: string;
    className?: string;
};

/**
 * The clip of your run: to watch, and to save or throw away. Thrown away,
 * it's gone; saved, it's a video file in your downloads.
 */
export function ClipPanel({
    state,
    onSave,
    onDiscard,
    saveLabel = 'OPSLAAN',
    discardLabel = 'WEGGOOIEN',
    className,
}: Props) {
    if (state.status === 'none' || state.status === 'recording') {
        return null;
    }

    return (
        <section
            aria-label="Clip van je run"
            className={cn(
                'flex w-[min(400px,100%)] flex-col border-4 border-xmas-ink bg-xmas-snow text-left text-xmas-cocoa shadow-pixel-lg',
                className,
            )}
        >
            <h3 className="m-0 border-b-4 border-xmas-ink bg-xmas-gold px-4 py-3 font-pixel text-[11px] leading-none font-normal text-xmas-ink">
                CLIP VAN JE RUN
            </h3>

            {state.status === 'making' ? (
                <p
                    role="status"
                    className="m-0 flex aspect-video items-center justify-center bg-xmas-ink font-terminal text-xl text-xmas-mint"
                >
                    Clip maken...
                </p>
            ) : state.decision === 'discarded' ? (
                <p className="m-0 px-4 py-3 font-terminal text-xl leading-tight">
                    De clip is weggegooid.
                </p>
            ) : (
                <video
                    src={state.clip.url}
                    controls
                    muted
                    playsInline
                    preload="metadata"
                    className="block aspect-video w-full bg-xmas-ink"
                />
            )}

            {state.status === 'ready' && state.decision === 'saved' && (
                <p
                    role="status"
                    className="m-0 px-4 py-3 font-terminal text-xl leading-tight"
                >
                    Opgeslagen in je downloads als{' '}
                    <span className="break-all text-xmas-holly">
                        {state.clip.fileName}
                    </span>
                </p>
            )}

            {(state.status === 'making' || state.decision === 'undecided') && (
                <div className="flex flex-col gap-2 px-4 py-3">
                    <p className="m-0 font-terminal text-xl leading-tight">
                        {state.status === 'ready'
                            ? `Bewaar je de clip (${clipSize(state.clip)})? Anders wordt hij weggegooid.`
                            : 'Bewaar je de clip? Anders wordt hij weggegooid.'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <PixelButton
                            variant="holly"
                            size="sm"
                            disabled={state.status !== 'ready'}
                            onClick={onSave}
                        >
                            <Download
                                aria-hidden="true"
                                strokeWidth={3}
                                strokeLinecap="square"
                                className="size-3"
                            />
                            {saveLabel}
                        </PixelButton>
                        <PixelButton
                            variant="snow"
                            size="sm"
                            disabled={state.status !== 'ready'}
                            onClick={onDiscard}
                        >
                            <Trash2
                                aria-hidden="true"
                                strokeWidth={3}
                                strokeLinecap="square"
                                className="size-3"
                            />
                            {discardLabel}
                        </PixelButton>
                    </div>
                </div>
            )}
        </section>
    );
}
