import { ArrowBigUp, ChevronsDown, Hand, Pause, Target } from 'lucide-react';
import { useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import type { TouchControls as Controls } from '@/lib/office-game/office-game';
import { cn } from '@/lib/utils';

/** How far (CSS px) the stick's knob goes from its middle: all the way. */
const STICK_RADIUS = 56;
/**
 * A finger put down left of this share of the screen's width walks, with
 * the stick appearing under it; anywhere else it looks round.
 */
const STICK_SIDE = 0.4;
/**
 * A finger lifted within this long (ms), having moved less than this
 * (CSS px), was a tap: it takes what's under the crosshair.
 */
const TAP_MS = 250;
const TAP_SLOP = 10;

type Finger =
    | { kind: 'stick'; originX: number; originY: number }
    | {
          kind: 'look';
          lastX: number;
          lastY: number;
          downAt: number;
          moved: number;
      };

type Props = {
    controls: Controls;
    isCrouching: boolean;
    /** The throwing line is within reach, or you're at it. */
    isLineInReach: boolean;
    isAtTheLine: boolean;
    /** Holding darts: the action button throws. */
    isHoldingDarts: boolean;
    onPause: () => void;
};

/**
 * Playing on a touch screen: drag on the left to walk (a stick appears under
 * your thumb; all the way out runs), drag anywhere else to look round, and
 * tap to take what's under the crosshair. Buttons on the right jump, crouch,
 * hold (a door shut, or a dart to throw) and go to the throwing line; one at
 * the top pauses.
 */
export function TouchControls({
    controls,
    isCrouching,
    isLineInReach,
    isAtTheLine,
    isHoldingDarts,
    onPause,
}: Props) {
    const fingers = useRef(new Map<number, Finger>());
    /** Where the stick is drawn, while a thumb is on it: middle and knob. */
    const [stick, setStick] = useState<{
        x: number;
        y: number;
        knobX: number;
        knobY: number;
    } | null>(null);

    const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
        // Only the view itself: the buttons on it handle their own.
        if (event.target !== event.currentTarget) {
            return;
        }

        event.currentTarget.setPointerCapture(event.pointerId);
        const bounds = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - bounds.left;
        const y = event.clientY - bounds.top;
        const hasStick = [...fingers.current.values()].some(
            ({ kind }) => kind === 'stick',
        );

        if (!hasStick && x < bounds.width * STICK_SIDE) {
            fingers.current.set(event.pointerId, {
                kind: 'stick',
                originX: event.clientX,
                originY: event.clientY,
            });
            setStick({ x, y, knobX: 0, knobY: 0 });

            return;
        }

        fingers.current.set(event.pointerId, {
            kind: 'look',
            lastX: event.clientX,
            lastY: event.clientY,
            downAt: event.timeStamp,
            moved: 0,
        });
    };

    const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
        const finger = fingers.current.get(event.pointerId);

        if (!finger) {
            return;
        }

        if (finger.kind === 'stick') {
            let dx = event.clientX - finger.originX;
            let dy = event.clientY - finger.originY;
            const length = Math.hypot(dx, dy);

            if (length > STICK_RADIUS) {
                dx = (dx / length) * STICK_RADIUS;
                dy = (dy / length) * STICK_RADIUS;
            }

            controls.move(dx / STICK_RADIUS, -dy / STICK_RADIUS);
            setStick((shown) =>
                shown ? { ...shown, knobX: dx, knobY: dy } : shown,
            );

            return;
        }

        const dx = event.clientX - finger.lastX;
        const dy = event.clientY - finger.lastY;
        finger.lastX = event.clientX;
        finger.lastY = event.clientY;
        finger.moved += Math.hypot(dx, dy);
        controls.look(dx, dy);
    };

    const onPointerUp = (event: PointerEvent<HTMLDivElement>): void => {
        const finger = fingers.current.get(event.pointerId);

        if (!finger) {
            return;
        }

        fingers.current.delete(event.pointerId);

        if (finger.kind === 'stick') {
            controls.move(0, 0);
            setStick(null);

            return;
        }

        if (
            event.type === 'pointerup' &&
            finger.moved < TAP_SLOP &&
            event.timeStamp - finger.downAt < TAP_MS
        ) {
            controls.tap();
        }
    };

    return (
        <div
            ref={withoutClicks}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="absolute inset-0 z-10 touch-none select-none [-webkit-touch-callout:none]"
        >
            {/* Where the stick is: under your thumb, or, at rest, a faint
                one where it's likely to go. */}
            <div
                aria-hidden="true"
                className={cn(
                    'pointer-events-none absolute flex items-center justify-center rounded-full border-2 border-xmas-snow/40 bg-xmas-ink/30',
                    !stick && 'opacity-50',
                )}
                style={{
                    width: STICK_RADIUS * 2,
                    height: STICK_RADIUS * 2,
                    ...(stick
                        ? {
                              left: stick.x - STICK_RADIUS,
                              top: stick.y - STICK_RADIUS,
                          }
                        : {
                              left: 'calc(env(safe-area-inset-left) + 32px)',
                              bottom: 'calc(env(safe-area-inset-bottom) + 32px)',
                          }),
                }}
            >
                <div
                    className={cn(
                        'size-12 rounded-full border-2 border-xmas-ink',
                        stick &&
                            Math.hypot(stick.knobX, stick.knobY) >=
                                STICK_RADIUS * 0.95
                            ? 'bg-xmas-gold'
                            : 'bg-xmas-snow/80',
                    )}
                    style={
                        stick
                            ? {
                                  transform: `translate(${stick.knobX}px, ${stick.knobY}px)`,
                              }
                            : undefined
                    }
                />
            </div>

            <div className="absolute top-[calc(env(safe-area-inset-top)+12px)] right-[calc(env(safe-area-inset-right)+12px)]">
                <TouchButton label="Pauze" onPress={onPause}>
                    <Pause className="size-5 fill-current" strokeWidth={0} />
                </TouchButton>
            </div>

            <div className="absolute right-[calc(env(safe-area-inset-right)+16px)] bottom-[calc(env(safe-area-inset-bottom)+16px)] grid grid-cols-2 items-end gap-3">
                <div className="col-span-2 flex justify-end">
                    {isLineInReach && (
                        <TouchButton
                            label={isAtTheLine ? 'Weg van de werplijn' : 'Naar de werplijn'}
                            onPress={controls.toOrOffTheLine}
                            wide
                        >
                            <Target className="size-4" strokeWidth={3} />
                            {isAtTheLine ? 'WEG' : 'WERPLIJN'}
                        </TouchButton>
                    )}
                </div>
                <TouchButton
                    label="Bukken"
                    isOn={isCrouching}
                    onPress={controls.crouch}
                >
                    <ChevronsDown className="size-6" strokeWidth={3} />
                </TouchButton>
                <TouchButton
                    label="Springen"
                    onPress={() => controls.jump(true)}
                    onRelease={() => controls.jump(false)}
                >
                    <ArrowBigUp className="size-7" strokeWidth={2.5} />
                </TouchButton>
                <div className="col-span-2">
                    <TouchButton
                        label={isHoldingDarts ? 'Gooien' : 'Pakken'}
                        onPress={() => controls.use(true)}
                        onRelease={() => controls.use(false)}
                        size="lg"
                        variant="gold"
                    >
                        <Hand className="size-6" strokeWidth={2.5} />
                        {isHoldingDarts ? 'GOOI' : 'PAK'}
                    </TouchButton>
                </div>
            </div>
        </div>
    );
}

/**
 * No click after a touch on the controls: the browser makes one up once the
 * finger lifts, on whatever is under it by then. Pausing, or taking the last
 * hat, puts a menu there, which it would press. Listened for on the element
 * itself, and never taken off, as it has to hear the touch end after the
 * controls are gone from the page: a touch keeps to where it started.
 */
function withoutClicks(layer: HTMLDivElement | null): void {
    layer?.addEventListener(
        'touchend',
        (event) => {
            if (event.cancelable) {
                event.preventDefault();
            }
        },
        { passive: false },
    );
}

type ButtonProps = {
    label: string;
    onPress: () => void;
    /** Let go (or the finger slid off the screen): for a button held down. */
    onRelease?: () => void;
    /** Shown pressed in, as a switch that's on: crouching. */
    isOn?: boolean;
    size?: 'md' | 'lg';
    variant?: 'ink' | 'gold';
    wide?: boolean;
    children: ReactNode;
};

/**
 * A round button for a thumb, acting as it's touched rather than on a
 * click, which comes late and not at all while another finger moves.
 */
function TouchButton({
    label,
    onPress,
    onRelease,
    isOn = false,
    size = 'md',
    variant = 'ink',
    wide = false,
    children,
}: ButtonProps) {
    const [isDown, setIsDown] = useState(false);
    // Let go is told once, however many of the events below say so.
    const isDownRef = useRef(false);
    const release = (): void => {
        if (isDownRef.current) {
            isDownRef.current = false;
            setIsDown(false);
            onRelease?.();
        }
    };

    return (
        <button
            type="button"
            aria-label={label}
            aria-pressed={onRelease ? undefined : isOn}
            onPointerDown={(event) => {
                event.stopPropagation();
                event.currentTarget.setPointerCapture(event.pointerId);
                isDownRef.current = true;
                setIsDown(true);
                onPress();
            }}
            onPointerUp={release}
            onPointerCancel={release}
            onLostPointerCapture={release}
            // Pressed already, as the finger went down.
            onClick={(event) => event.preventDefault()}
            className={cn(
                'flex touch-none items-center justify-center gap-2 border-3 border-xmas-ink font-pixel text-[10px] leading-none shadow-pixel-sm select-none',
                size === 'lg' ? 'h-16 w-full' : 'size-14',
                wide && 'w-auto px-4',
                variant === 'gold'
                    ? 'bg-xmas-gold/90 text-xmas-cocoa'
                    : 'bg-xmas-ink/70 text-xmas-snow',
                isOn && 'bg-xmas-holly text-xmas-snow',
                (isDown || isOn) && 'translate-[3px] shadow-none',
            )}
        >
            {children}
        </button>
    );
}
