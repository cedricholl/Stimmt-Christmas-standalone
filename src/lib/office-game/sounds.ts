import { isSoundMuted, setSoundMuted } from '../sound-setting';
import { RING_SECONDS, SWING_SECONDS } from './secret-passage';

/**
 * The game's sounds, made on the spot with the Web Audio API rather than
 * played from files: footsteps and Santa's sleigh bells, a jump and a
 * landing, the doors and the secret passage, the elf hats, the old phone and
 * the shiba, over the wind outside and the hum of the office. Nothing is
 * downloaded, and the browser only lets it play once you've clicked, which
 * you do to start walking.
 *
 * Each is built from a few layers (a heel and a toe, a knock and the wood
 * ringing after it), a little different every time. What happens somewhere
 * comes from there, left or right of you and fainter further off, duller
 * through a wall; and everything echoes as the room you're in does.
 */

/** How loud everything is together. */
const VOLUME = 0.5;
/** A sound played again within this (s) of itself is skipped. */
const SAME_SOUND_GAP = 0.06;
/**
 * How loud each sound is against the others, on top of its own make-up: set
 * by rendering every one offline and measuring it, so what you should notice
 * (a hat nearby, the bark, crouching) stands clear of the hum, and nothing
 * that happens often (a step) drowns out the rest.
 */
const LEVELS: Partial<Record<SoundName, number>> = {
    step: 1.3,
    runStep: 1.4,
    sleighBells: 3,
    jump: 2,
    crouch: 6,
    standUp: 6,
    hatNear: 2,
    pickUp: 2,
    phoneNear: 1.8,
    bark: 1.6,
};
/**
 * The whole mix: below this (Hz) there's only rumble that muddies it, which
 * small speakers can't play anyway; and however much plays at once (the
 * fanfare over a landing over the wind), it never crackles: past this share
 * of the loudest it can be, a peak is rounded off rather than cut flat. (The
 * browser's own compressor was tried for it: it turned the thuds down by
 * 10 dB, far below where it should have done anything.)
 */
const LOWEST_FREQUENCY = 30;
const ROUNDED_FROM = 0.6;
/** The echo leaves out what's lower than this (Hz): a thud's boom would only muddy it. */
const ECHO_LOWEST = 150;
/**
 * Further off, a sound is duller, as the air and everything in the room take
 * its highs: this far (m) off, the highest it still has (Hz) is halved.
 */
const DULLER_AFTER = 10;
const HIGHEST_HEARD = 20000;
/** How long (ms) the longest sound lasts, echo and all: then it's let go. */
const LONGEST_SOUND_MS = 6000;
/** The notes (Hz) of the chime for a found hat, and of the fanfare. */
const HAT_CHIME = [1046.5, 1318.5, 1568];
const FANFARE = [784, 988, 1175, 1568, 1175, 1568];
/** The chord (Hz) held under the fanfare: G major. */
const FANFARE_CHORD = [392, 493.88, 587.33, 783.99];
/** The notes (Hz) of the jingle when you first come near the phone. */
const PHONE_NEAR_JINGLE = [1568, 1318.5, 1568, 2093];
/** The phone's two bells (Hz), and how often (Hz) its hammer hits them. */
const PHONE_BELLS = [1150, 1400];
const PHONE_HAMMER = 22;
/**
 * Something somewhere else: this far off (m) it's as loud as by you, and it
 * fades further off this quickly.
 */
const NEAR_BY = 1.2;
const FADE_WITH_DISTANCE = 1.2;
/** Through a wall: only what's lower than this (Hz) gets through, quieter. */
const THROUGH_A_WALL = 700;
const THROUGH_A_WALL_VOLUME = 0.55;
/** How far apart (-1 left to 1 right) your left and right foot sound. */
const FOOT_APART = 0.12;
/**
 * The wind outside: this loud anywhere in the office, this much louder right
 * at a window, rising and falling in gusts; whistling through the window
 * frames only close to one.
 */
const WIND_INSIDE = 0.05;
const WIND_AT_WINDOW = 0.22;
const WHISTLE_AT_WINDOW = 0.4;
/**
 * The gusts: as random as real ones, each taking about this long (s) to rise
 * and fall, and only coming round again after this long (s).
 */
const GUST_LENGTH = 2.5;
const GUSTS_REPEAT_AFTER = 60;
/** The office's hum: the mains, the lights' buzz, the computers' fans. */
const HUM = 0.025;
const LIGHTS_BUZZ = 0.004;
const FANS = 0.03;
/** How quickly (s) the wind follows you to and from the windows. */
const AMBIENCE_SMOOTHING = 0.6;
/** How quickly (s) the echo changes as you go from one room to another. */
const ACOUSTICS_SMOOTHING = 0.3;

/**
 * How the room you're in echoes: the open office, a room with walls of its
 * own, or a tiny one, the phone booth or the secret room behind it.
 */
export type Acoustics = 'office' | 'room' | 'booth';

const ACOUSTICS: Record<
    Acoustics,
    {
        /** How long (s) its echo takes to die away. */
        seconds: number;
        /** How bright (0 to 1) the echo starts, before it dulls. */
        brightness: number;
        /** When (s) the first echoes off the nearest walls come back. */
        reflections: number[];
        /** How much of a sound echoes. */
        wet: number;
    }
> = {
    office: {
        seconds: 1.4,
        brightness: 0.35,
        reflections: [0.019, 0.027, 0.041, 0.058],
        wet: 0.22,
    },
    room: {
        seconds: 0.6,
        brightness: 0.45,
        reflections: [0.007, 0.011, 0.017, 0.023],
        wet: 0.2,
    },
    booth: {
        seconds: 0.25,
        brightness: 0.6,
        reflections: [0.002, 0.004, 0.006, 0.009],
        wet: 0.3,
    },
};

/**
 * What a struck thing rings with: its overtones, as multiples of the note,
 * how loud each is and how long it lasts, as shares of the lowest.
 */
type Partials = { ratios: number[]; gains: number[]; decays: number[] };

/** A glockenspiel's bar: bright, clean, for chimes and fanfares. */
const GLOCKENSPIEL: Partials = {
    ratios: [1, 2.76, 5.4, 8.93],
    gains: [1, 0.3, 0.1, 0.04],
    decays: [1, 0.45, 0.25, 0.12],
};
/** A little jingle bell, on Santa's belt or an elf hat's tip. */
const JINGLE_BELL: Partials = {
    ratios: [1, 1.59, 2.14, 2.83],
    gains: [1, 0.6, 0.45, 0.3],
    decays: [1, 0.8, 0.6, 0.5],
};
/** One of the old phone's bells. */
const PHONE_GONG: Partials = {
    ratios: [1, 2.32, 4.25, 6.63],
    gains: [1, 0.5, 0.25, 0.1],
    decays: [1, 0.7, 0.4, 0.25],
};
/** A plank or a panel of wood: a door, a desk. */
const WOOD: Partials = {
    ratios: [1, 2.42, 3.97, 5.6],
    gains: [1, 0.45, 0.2, 0.08],
    decays: [1, 0.55, 0.35, 0.2],
};
/** A small bit of metal: a latch, a door handle, a pen on a desk. */
const METAL: Partials = {
    ratios: [1, 1.6, 2.3],
    gains: [1, 0.6, 0.35],
    decays: [1, 0.7, 0.5],
};
/** How loud a creak's slips are made, for it to be as loud as it's asked. */
const SLIP_LOUDNESS = 10;
/** Overtones higher than this (Hz) are left out, as they'd only distort. */
const HIGHEST_OVERTONE = 18000;

export type SoundName =
    | 'step'
    | 'runStep'
    | 'woodStep'
    | 'sleighBells'
    | 'jump'
    | 'land'
    | 'woodLand'
    | 'headBump'
    | 'crouch'
    | 'standUp'
    | 'doorCreak'
    | 'doorBump'
    | 'doorLatch'
    | 'passageOpens'
    | 'passageShuts'
    | 'pickUp'
    | 'phoneNear'
    | 'hatNear'
    | 'hatFound'
    | 'allHatsFound'
    | 'phoneRing'
    | 'bark'
    | 'dartThrow'
    | 'dartHit'
    | 'dartBounce'
    | 'dartLand'
    | 'dartsTaken';

/** The steps, which go left foot, right foot. */
const STEPS: SoundName[] = ['step', 'runStep', 'woodStep'];

/** A place in the office, in metres, as three.js has it. */
export type Point = { x: number; y: number; z: number };

export type PlayOptions = {
    /** Times the sound's own loudness. */
    volume?: number;
    /** Times its notes, for a tune that rises: each hat you find, higher. */
    pitch?: number;
    /** Where it comes from; without it, from you. */
    at?: Point;
    /** It's on the other side of a wall: duller and quieter. */
    isMuffled?: boolean;
};

export type GameSounds = {
    play: (name: SoundName, options?: PlayOptions) => void;
    /** Where you are, the way you look and which way is up for you. */
    setListener: (position: Point, forward: Point, up: Point) => void;
    /** How the room you're in echoes. */
    setAcoustics: (acoustics: Acoustics) => void;
    /**
     * How near a window you are, 0 (far off) to 1 (right at it): the wind
     * outside grows louder towards it.
     */
    setWindowNearness: (nearness: number) => void;
    isMuted: () => boolean;
    setMuted: (isMuted: boolean) => void;
    /** Starts the sound, on a click: browsers keep it silent until then. */
    wake: () => void;
    /**
     * Silences everything, the wind and hum too, until it wakes again: while
     * paused, and so in a tab in the background.
     */
    sleep: () => void;
    /**
     * Everything you hear, as a stream to record: null until the sound has
     * woken (on the first click), as there's nothing to hear before.
     */
    recordingStream: () => MediaStream | null;
    dispose: () => void;
};

export function createGameSounds({
    hasAmbience = true,
}: {
    /**
     * The office's wind and hum under everything: not for the hunt in your
     * own room, which has its own sounds.
     */
    hasAmbience?: boolean;
} = {}): GameSounds {
    let mixer: Mixer | null = null;
    let isMuted = isSoundMuted();
    /**
     * Put to sleep (paused): what happens meanwhile isn't heard, not even
     * later, when it would all sound at once as it wakes.
     */
    let isAsleep = false;
    let acoustics: Acoustics = 'office';
    let foot = 1;
    const lastPlayed = new Map<SoundName, number>();
    /** Where you are (m): how far off a sound is. */
    const heardAt: Point = { x: 0, y: 0, z: 0 };
    /** Where a recording listens in, once one has asked. */
    let recording: MediaStreamAudioDestinationNode | null = null;

    const wake = (): void => {
        isAsleep = false;

        if (!mixer) {
            mixer = startMixer(isMuted ? 0 : VOLUME, acoustics, hasAmbience);
        }

        // Every time, not only when it's suspended: a sleep just asked for
        // may not have happened yet, and the two are done in turn.
        void mixer.context.resume();
    };

    const play = (
        name: SoundName,
        { volume = 1, pitch = 1, at, isMuffled = false }: PlayOptions = {},
    ): void => {
        if (!mixer || isMuted || isAsleep) {
            return;
        }

        const { context } = mixer;
        const now = context.currentTime;

        if (now - (lastPlayed.get(name) ?? -Infinity) < SAME_SOUND_GAP) {
            return;
        }

        lastPlayed.set(name, now);

        if (STEPS.includes(name)) {
            foot = -foot;
        }

        const out = context.createGain();
        out.gain.value =
            volume *
            (LEVELS[name] ?? 1) *
            (isMuffled ? THROUGH_A_WALL_VOLUME : 1);
        let last: AudioNode = out;

        if (isMuffled) {
            const wall = context.createBiquadFilter();
            wall.type = 'lowpass';
            wall.frequency.value = THROUGH_A_WALL;
            last = last.connect(wall);
        }

        // Further off, it's duller, and more of what reaches you is the
        // room's echo: the sound itself fades with the distance, its echo,
        // all through the room, much less.
        let toEcho = 1;

        if (at) {
            const distance = Math.hypot(
                at.x - heardAt.x,
                at.y - heardAt.y,
                at.z - heardAt.z,
            );
            const air = new BiquadFilterNode(context, {
                type: 'lowpass',
                frequency: HIGHEST_HEARD / (1 + distance / DULLER_AFTER),
                Q: 0.5,
            });
            last = last.connect(air);
            toEcho = Math.sqrt(
                NEAR_BY /
                    (NEAR_BY +
                        FADE_WITH_DISTANCE * Math.max(distance - NEAR_BY, 0)),
            );
        }

        const echoSend = new GainNode(context, { gain: toEcho });
        last.connect(echoSend).connect(mixer.echo);

        if (at) {
            const panner = new PannerNode(context, {
                panningModel: 'HRTF',
                distanceModel: 'inverse',
                refDistance: NEAR_BY,
                rolloffFactor: FADE_WITH_DISTANCE,
                positionX: at.x,
                positionY: at.y,
                positionZ: at.z,
            });
            last = last.connect(panner);
        }

        last.connect(mixer.effects);
        SOUNDS[name]({ ...mixer, out, now, pitch, foot });
        window.setTimeout(() => {
            last.disconnect();
            echoSend.disconnect();
        }, LONGEST_SOUND_MS);
    };

    return {
        play,
        setListener: (position, forward, up) => {
            heardAt.x = position.x;
            heardAt.y = position.y;
            heardAt.z = position.z;

            if (!mixer) {
                return;
            }

            const { listener } = mixer.context;

            // Firefox has no AudioParams on the listener, only the old calls.
            if (!listener.positionX) {
                listener.setPosition(position.x, position.y, position.z);
                listener.setOrientation(
                    forward.x,
                    forward.y,
                    forward.z,
                    up.x,
                    up.y,
                    up.z,
                );

                return;
            }

            listener.positionX.value = position.x;
            listener.positionY.value = position.y;
            listener.positionZ.value = position.z;
            listener.forwardX.value = forward.x;
            listener.forwardY.value = forward.y;
            listener.forwardZ.value = forward.z;
            listener.upX.value = up.x;
            listener.upY.value = up.y;
            listener.upZ.value = up.z;
        },
        setAcoustics: (next) => {
            if (next === acoustics) {
                return;
            }

            acoustics = next;
            mixer?.setAcoustics(next);
        },
        setWindowNearness: (nearness) => mixer?.setWindowNearness(nearness),
        isMuted: () => isMuted,
        setMuted: (muted) => {
            isMuted = muted;
            setSoundMuted(muted);
            mixer?.setVolume(muted ? 0 : VOLUME);
        },
        wake,
        sleep: () => {
            isAsleep = true;
            void mixer?.context.suspend();
        },
        recordingStream: () => {
            if (!mixer) {
                return null;
            }

            if (!recording) {
                recording = mixer.context.createMediaStreamDestination();
                mixer.output.connect(recording);
            }

            return recording.stream;
        },
        dispose: () => {
            recording = null;
            void mixer?.context.close();
            mixer = null;
        },
    };
}

/** What every sound is made with. */
type Sources = {
    context: AudioContext;
    /** Two seconds of white noise, different in each ear. */
    noise: AudioBuffer;
    /** Two seconds of brown noise: deep, for thuds and rumbles. */
    rumble: AudioBuffer;
};

type Studio = Sources & {
    out: AudioNode;
    /** When (s, on the context's clock) the sound starts. */
    now: number;
    /** Times its notes. */
    pitch: number;
    /** -1 for the left foot, 1 for the right. */
    foot: number;
};

type Mixer = Sources & {
    /** Where every sound goes on to you, as it is. */
    effects: AudioNode;
    /** And into the room's echo, which comes from all round you. */
    echo: AudioNode;
    setVolume: (volume: number) => void;
    setAcoustics: (acoustics: Acoustics) => void;
    setWindowNearness: (nearness: number) => void;
    /** All of it together, as it goes to the speakers. */
    output: AudioNode;
};

/**
 * The sound's wiring: the effects, dry and through an echo for each kind of
 * room (only the one you're in let through), and the ambience, all with the
 * deepest rumble cut, to the main volume, and held under the ceiling.
 */
function startMixer(
    volume: number,
    acoustics: Acoustics,
    hasAmbience: boolean,
): Mixer {
    const context = new AudioContext();
    const sources: Sources = {
        context,
        noise: whiteNoise(context),
        rumble: brownNoise(context),
    };
    const ceiling = softCeiling(context);
    ceiling.connect(context.destination);
    const master = context.createGain();
    master.gain.value = volume;
    master.connect(ceiling);
    const lowCut = new BiquadFilterNode(context, {
        type: 'highpass',
        frequency: LOWEST_FREQUENCY,
        Q: 0.7,
    });
    lowCut.connect(master);
    const effects = context.createGain();
    effects.connect(lowCut);
    const echo = new BiquadFilterNode(context, {
        type: 'highpass',
        frequency: ECHO_LOWEST,
        Q: 0.7,
    });

    const echoes = (Object.keys(ACOUSTICS) as Acoustics[]).map((kind) => {
        const room = new ConvolverNode(context, {
            buffer: impulseResponse(context, ACOUSTICS[kind]),
        });
        const send = context.createGain();
        send.gain.value = kind === acoustics ? ACOUSTICS[kind].wet : 0;
        echo.connect(send).connect(room).connect(lowCut);

        return { kind, send };
    });

    const ambience = hasAmbience
        ? startAmbience(sources, lowCut)
        : { setWindowNearness: () => {} };

    return {
        ...sources,
        effects,
        echo,
        setVolume: (next) =>
            master.gain.setTargetAtTime(next, context.currentTime, 0.02),
        setAcoustics: (next) => {
            for (const { kind, send } of echoes) {
                send.gain.setTargetAtTime(
                    kind === next ? ACOUSTICS[kind].wet : 0,
                    context.currentTime,
                    ACOUSTICS_SMOOTHING,
                );
            }
        },
        setWindowNearness: ambience.setWindowNearness,
        output: ceiling,
    };
}

const SOUNDS: Record<SoundName, (studio: Studio) => void> = {
    step: (studio) => footstep(studio, 1),
    runStep: (studio) => footstep(studio, 1.4),
    // On a desk or a table: a hollow knock, the wood ringing after it, and
    // what's lying on it rattling.
    woodStep: (studio) => {
        const onFoot = footSide(studio);
        strike(onFoot, WOOD, {
            frequency: 180 + Math.random() * 50,
            length: 0.12,
            volume: 0.28,
        });
        hiss(onFoot, { frequency: 1800, q: 2, length: 0.012, volume: 0.25 });
        thud(onFoot, { frequency: 300, length: 0.05, volume: 0.25 });
        rattle(onFoot, { count: 2, after: 0.02, spread: 0.06, volume: 0.04 });
    },
    // Santa's belt of little bells, shaken down by the step and up again.
    sleighBells: (studio) => {
        shake(studio, 0, 1);
        shake(studio, 0.09 + Math.random() * 0.03, 0.55);
    },
    // Pushing off: the soles' scuff, and the coat swishing up.
    jump: (studio) => {
        thud(studio, { frequency: 400, length: 0.05, volume: 0.25 });
        hiss(studio, {
            at: 0.02,
            frequency: 700,
            sweepTo: 2000,
            q: 0.9,
            attack: 0.04,
            length: 0.18,
            volume: 0.3,
        });
    },
    // Your weight coming down, the boots, and the coat settling.
    land: (studio) => {
        tone(studio, {
            frequency: 95,
            glideTo: 42,
            length: 0.14,
            volume: 0.45,
        });
        thud(studio, { frequency: 220, length: 0.16, volume: 0.9 });
        hiss(studio, { frequency: 500, q: 1, length: 0.06, volume: 0.2 });
        coatSettling(studio);
    },
    woodLand: (studio) => {
        tone(studio, { frequency: 90, glideTo: 50, length: 0.1, volume: 0.25 });
        strike(studio, WOOD, { frequency: 150, length: 0.25, volume: 0.45 });
        strike(studio, WOOD, { frequency: 235, length: 0.18, volume: 0.25 });
        hiss(studio, { frequency: 1500, q: 2, length: 0.015, volume: 0.3 });
        rattle(studio, { count: 4, after: 0.02, spread: 0.15, volume: 0.06 });
        coatSettling(studio);
    },
    // Down on your haunches: the coat bunching up, the boots' leather
    // creasing, the belt's bells shaken a little; up again, the other way.
    crouch: (studio) => crouching(studio, true),
    standUp: (studio) => crouching(studio, false),
    // Head against one of the acoustic panels hung from the ceiling: a dull
    // thud, the panel swaying on its wires, and a little cartoon bonk.
    headBump: (studio) => {
        tone(studio, {
            frequency: 130,
            glideTo: 70,
            length: 0.1,
            volume: 0.35,
        });
        thud(studio, { frequency: 450, length: 0.08, volume: 0.6 });
        strike(studio, WOOD, {
            at: 0.005,
            frequency: 240,
            length: 0.35,
            volume: 0.12,
        });
        tone(studio, {
            frequency: 520,
            glideTo: 260,
            length: 0.16,
            volume: 0.1,
        });
        rattle(studio, { count: 3, after: 0.05, spread: 0.2, volume: 0.025 });
    },
    // The hinge, as the door starts to swing: wood rubbing on metal, never
    // quite the same twice.
    doorCreak: (studio) => {
        creak(studio, {
            length: 0.45 + Math.random() * 0.4,
            from: 70 + Math.random() * 30,
            to: 110 + Math.random() * 50,
            volume: 0.8,
            resonances: [380, 950, 2100],
        });
    },
    // Against its stop: the leaf thuds and rings, and the handle rattles.
    doorBump: (studio) => {
        strike(studio, WOOD, {
            frequency: 105 + Math.random() * 25,
            length: 0.22,
            volume: 0.4,
        });
        thud(studio, { frequency: 300, length: 0.08, volume: 0.6 });
        hiss(studio, { frequency: 1500, q: 2, length: 0.01, volume: 0.2 });
        strike(studio, METAL, {
            at: 0.01,
            frequency: 2900,
            length: 0.09,
            volume: 0.05,
        });
        strike(studio, METAL, {
            at: 0.05,
            frequency: 3100,
            length: 0.06,
            volume: 0.025,
        });
    },
    // Shut: the bolt slides over the strike plate, clicks home, and the leaf
    // settles into its frame.
    doorLatch: (studio) => {
        hiss(studio, {
            frequency: 4200,
            q: 2,
            attack: 0.015,
            length: 0.03,
            volume: 0.12,
        });
        strike(studio, METAL, {
            at: 0.025,
            frequency: 3300,
            length: 0.035,
            volume: 0.25,
        });
        hiss(studio, {
            at: 0.025,
            frequency: 2500,
            q: 3,
            length: 0.008,
            volume: 0.3,
        });
        strike(studio, WOOD, {
            at: 0.03,
            frequency: 140,
            length: 0.12,
            volume: 0.3,
        });
        thud(studio, { at: 0.03, frequency: 250, length: 0.06, volume: 0.4 });
    },
    passageOpens: (studio) => passageDoor(studio, true),
    passageShuts: (studio) => passageDoor(studio, false),
    // The phone off its hiding place: the handset rattling in its cradle,
    // the bell inside it tinkling, the cord, and a sparkle: found it.
    pickUp: (studio) => {
        for (const [at, frequency] of [
            [0, 2100],
            [0.035, 1700],
            [0.07, 2500],
        ]) {
            hiss(studio, {
                at,
                frequency: frequency + Math.random() * 300,
                q: 6,
                length: 0.012,
                volume: 0.7,
            });
        }

        strike(studio, PHONE_GONG, {
            at: 0.04,
            frequency: PHONE_BELLS[1],
            length: 0.6,
            volume: 0.025,
        });
        hiss(studio, {
            at: 0.05,
            type: 'highpass',
            frequency: 3000,
            attack: 0.03,
            length: 0.12,
            volume: 0.03,
        });
        glockenspiel(studio, { at: 0.12, frequency: 1568, volume: 0.06 });
        glockenspiel(studio, { at: 0.2, frequency: 2093, volume: 0.06 });
    },
    // A little magic round the phone, the first time you come near it.
    phoneNear: (studio) => {
        PHONE_NEAR_JINGLE.forEach((frequency, i) =>
            glockenspiel(studio, {
                at: i * 0.11,
                frequency,
                length: 0.5,
                volume: 0.07,
            }),
        );
        sparkle(studio, { count: 8, after: 0.1, spread: 0.5, volume: 0.015 });
    },
    // A hat close by: the bell on its tip, and a glitter round it.
    hatNear: (studio) => {
        const frequency = 3800 + Math.random() * 400;
        strike(studio, JINGLE_BELL, { frequency, length: 0.25, volume: 0.07 });
        strike(studio, JINGLE_BELL, {
            at: 0.1 + Math.random() * 0.05,
            frequency: frequency * 1.02,
            length: 0.2,
            volume: 0.03,
        });
        sparkle(studio, { count: 4, after: 0, spread: 0.3, volume: 0.02 });
    },
    // The hat snatched up: the felt swishing, its bell shaken, and a chime,
    // a little higher with every hat.
    hatFound: (studio) => {
        hiss(studio, {
            frequency: 900,
            sweepTo: 1600,
            q: 1,
            attack: 0.03,
            length: 0.15,
            volume: 0.08,
        });

        for (const at of [0, 0.06, 0.13]) {
            strike(studio, JINGLE_BELL, {
                at,
                frequency: 3800 + Math.random() * 300,
                length: 0.2,
                volume: 0.05,
            });
        }

        HAT_CHIME.forEach((frequency, i) =>
            glockenspiel(studio, {
                at: 0.05 + i * 0.08,
                frequency: frequency * studio.pitch,
                length: 0.7,
                volume: 0.16,
            }),
        );
    },
    // Every hat: a fanfare over a warm chord, a roll of sleigh bells, and a
    // shower of sparkles at the end.
    allHatsFound: (studio) => {
        FANFARE.forEach((frequency, i) => {
            const at = i * 0.12;
            const isLast = i === FANFARE.length - 1;
            glockenspiel(studio, {
                at,
                frequency,
                length: isLast ? 1.6 : 0.5,
                volume: 0.2,
            });

            if (isLast) {
                glockenspiel(studio, {
                    at,
                    frequency: frequency * 2,
                    length: 1.2,
                    volume: 0.08,
                });
            }
        });

        for (const frequency of FANFARE_CHORD) {
            pad(studio, { at: 0.1, frequency, length: 3.2, volume: 0.03 });
        }

        for (let at = 0; at < 1.4; at += 0.07) {
            shake(studio, at, 0.6 * (1 - at / 1.4), 3);
        }

        sparkle(studio, { count: 12, after: 0.7, spread: 1, volume: 0.02 });
    },
    // An old phone's bells, as long as it rattles on the table: its hammer
    // buzzing between them in two bursts.
    phoneRing: (studio) => {
        for (let at = 0; at < RING_SECONDS; at += 0.8) {
            ringBurst(studio, at, 0.4);
        }
    },
    // Woef, twice: a yappy shiba, the second a little higher.
    bark: (studio) => {
        woef(studio, 0, 1);
        woef(studio, 0.24 + Math.random() * 0.04, 1.08);
    },
    // A dart leaving your hand: the air past its flights, and your sleeve.
    dartThrow: (studio) => {
        hiss(studio, {
            frequency: 900,
            sweepTo: 2600,
            q: 1.2,
            attack: 0.02,
            length: 0.14,
            volume: 0.08,
        });
        hiss(studio, {
            at: 0.03,
            type: 'highpass',
            frequency: 4000,
            attack: 0.01,
            length: 0.08,
            volume: 0.02,
        });
    },
    // Into the board: the tip's sharp tick, the sisal's dull thock, the
    // board knocking on the wall behind it, and the barrel ringing faintly.
    dartHit: (studio) => {
        hiss(studio, { frequency: 2200, q: 1.5, length: 0.012, volume: 0.5 });
        strike(studio, WOOD, {
            frequency: 240 + Math.random() * 40,
            length: 0.07,
            volume: 0.25,
        });
        thud(studio, { frequency: 400, length: 0.05, volume: 0.4 });
        strike(studio, METAL, {
            at: 0.004,
            frequency: 3200 + Math.random() * 400,
            length: 0.05,
            volume: 0.02,
        });
    },
    // Its steel tip off something hard: a clink, and a tick.
    dartBounce: (studio) => {
        hiss(studio, { frequency: 3500, q: 3, length: 0.006, volume: 0.3 });
        strike(studio, METAL, {
            frequency: 2800 + Math.random() * 1000,
            length: 0.08,
            volume: 0.12,
        });
    },
    // Coming to rest: a soft tap, and it rolling a little, clicking.
    dartLand: (studio) => {
        thud(studio, { frequency: 300, length: 0.04, volume: 0.15 });
        rattle(studio, { count: 3, after: 0, spread: 0.12, volume: 0.05 });
    },
    // Pulling them out of the board, or up off the floor: a squeak or two
    // of the tips against the sisal, and the barrels clinking in your hand.
    dartsTaken: (studio) => {
        for (const at of [0, 0.12]) {
            hiss(studio, {
                at,
                frequency: 1800,
                sweepTo: 1200,
                q: 2,
                attack: 0.01,
                length: 0.05,
                volume: 0.08,
            });
        }

        strike(studio, METAL, {
            at: 0.2,
            frequency: 3200,
            length: 0.04,
            volume: 0.04,
        });
    },
};

/**
 * A step on the carpet: the heel's soft thump through it, the toe rolling
 * off, and the carpet's fibres brushed. `weight` is 1 walking, more running.
 */
function footstep(studio: Studio, weight: number): void {
    const onFoot = footSide(studio);
    const loudness = 0.32 * weight * vary(0.15);
    thud(onFoot, {
        frequency: 260 + Math.random() * 80,
        q: 0.7,
        attack: 0.004,
        length: 0.07,
        volume: loudness * 1.6,
    });
    // The floor under the carpet giving a little: a thud, not a note.
    thud(onFoot, {
        frequency: 120 + Math.random() * 30,
        sweepTo: 70,
        q: 2.5,
        attack: 0.003,
        length: 0.08,
        volume: loudness * 1.4,
    });
    // The heel's edge meeting it first: what makes a step sound like one.
    hiss(onFoot, {
        type: 'lowpass',
        frequency: 2500 + Math.random() * 1000,
        attack: 0.0005,
        length: 0.006,
        volume: loudness * 0.25,
    });
    const toe = (weight > 1 ? 0.035 : 0.06) + Math.random() * 0.02;
    hiss(onFoot, {
        at: toe,
        frequency: 550 + Math.random() * 250,
        q: 1.2,
        length: 0.045,
        volume: loudness * 0.5,
    });
    hiss(onFoot, {
        at: toe / 2,
        type: 'highpass',
        frequency: 2500 + Math.random() * 1500,
        q: 0.5,
        attack: 0.01,
        length: 0.09,
        volume: 0.03 * weight * vary(0.15),
    });
}

/** The studio with a step's own way out: a touch to the side of its foot. */
function footSide(studio: Studio): Studio {
    return toSide(studio, studio.foot * FOOT_APART);
}

/** The same studio, with its way out set `pan` (-1 left to 1 right). */
function toSide(studio: Studio, pan: number): Studio {
    const side = new StereoPannerNode(studio.context, { pan });
    side.connect(studio.out);

    return { ...studio, out: side };
}

/** Crouching, `isGoingDown`, or standing up again. */
function crouching(studio: Studio, isGoingDown: boolean): void {
    const [from, to] = isGoingDown ? [1600, 700] : [700, 1600];
    hiss(studio, {
        frequency: from,
        sweepTo: to,
        q: 0.8,
        attack: 0.04,
        length: 0.22,
        volume: 0.08,
    });
    hiss(studio, {
        at: isGoingDown ? 0.12 : 0,
        frequency: 500,
        q: 3,
        attack: 0.01,
        length: 0.05,
        volume: 0.12,
    });
    shake(studio, isGoingDown ? 0.1 : 0.03, 0.35, 3);
}

/** The coat settling after a landing. */
function coatSettling(studio: Studio): void {
    hiss(studio, {
        at: 0.03,
        frequency: 1800,
        sweepTo: 900,
        q: 0.8,
        attack: 0.02,
        length: 0.16,
        volume: 0.06,
    });
}

/** Santa's bells shaken once, `at` (s) in, this `loudly`. */
function shake(studio: Studio, at: number, loudly: number, bells = 6): void {
    const count = bells - 1 + Math.floor(Math.random() * 3);

    for (let i = 0; i < count; i++) {
        // Each in its own place round the belt.
        strike(studio, JINGLE_BELL, {
            at: at + Math.random() * 0.035,
            frequency: 2900 + Math.random() * 1500,
            length: 0.1 + Math.random() * 0.15,
            volume: 0.026 * loudly * vary(0.3),
            pan: (Math.random() * 2 - 1) * 0.4,
        });
    }

    // The pellets inside them, rattling.
    hiss(studio, {
        at,
        type: 'highpass',
        frequency: 6500,
        q: 0.7,
        length: 0.05,
        volume: 0.025 * loudly,
    });
}

/** How many short sounds, scattered from `after` over `spread` (s). */
type Scattered = {
    count: number;
    after: number;
    spread: number;
    volume: number;
};

/** Small hard things knocked about: pens, a mug, a panel's wires. */
function rattle(
    studio: Studio,
    { count, after, spread, volume }: Scattered,
): void {
    for (let i = 0; i < count; i++) {
        strike(studio, METAL, {
            at: after + Math.random() * spread,
            frequency: 2500 + Math.random() * 2500,
            length: 0.03 + Math.random() * 0.03,
            volume: volume * vary(0.4),
        });
    }
}

/**
 * Tiny, high glints of glockenspiel, scattered over `spread` (s), and round
 * you, left and right.
 */
function sparkle(
    studio: Studio,
    { count, after, spread, volume }: Scattered,
): void {
    for (let i = 0; i < count; i++) {
        glockenspiel(toSide(studio, (Math.random() * 2 - 1) * 0.7), {
            at: after + Math.random() * spread,
            frequency: 3000 + Math.random() * 3000,
            length: 0.2,
            volume: volume * vary(0.4),
        });
    }
}

/**
 * The secret door swinging, as heavy as it looks: a low rumble that starts
 * and stops slowly like the door, the hinge groaning, grit scraping under it
 * thickest at full speed, and a thud and a little dust as it stops. Shutting
 * it is a little lower, and ends with the latch.
 */
function passageDoor(studio: Studio, isOpening: boolean): void {
    const { context, out, rumble, now } = studio;
    const pitch = isOpening ? 1 : 0.85;
    const length = SWING_SECONDS;

    const source = context.createBufferSource();
    source.buffer = rumble;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 160 * pitch;
    filter.Q.value = 0.8;
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.gain.setValueCurveAtTime(
        Float32Array.from(
            { length: 16 },
            (_, i) => 0.9 * Math.sin((Math.PI * i) / 15) ** 1.5,
        ),
        now,
        length,
    );
    source.connect(filter).connect(gain).connect(out);
    source.start(now, Math.random());
    source.stop(now + length + 0.05);

    creak(studio, {
        at: 0.1,
        length: length * 0.75,
        from: 45 * pitch,
        to: 70 * pitch,
        volume: 0.1,
        resonances: [180 * pitch, 420 * pitch, 900 * pitch],
    });

    for (let at = 0; at < length;) {
        const speed = Math.sin((Math.PI * at) / length);
        hiss(studio, {
            at,
            frequency: 900 + Math.random() * 2200,
            q: 3,
            attack: 0.001,
            length: 0.006 + Math.random() * 0.012,
            volume: 0.03 + speed * 0.08,
        });
        at += 0.012 + (1 - speed) * 0.08 + Math.random() * 0.02;
    }

    tone(studio, {
        at: length,
        frequency: 70 * pitch,
        glideTo: 38,
        length: 0.3,
        volume: 0.4,
    });
    thud(studio, { at: length, frequency: 200, length: 0.3, volume: 0.9 });
    strike(studio, WOOD, {
        at: length,
        frequency: 95 * pitch,
        length: 0.4,
        volume: 0.25,
    });

    for (let i = 0; i < 6; i++) {
        hiss(studio, {
            at: length + 0.05 + Math.random() * 0.35,
            frequency: 3000 + Math.random() * 3000,
            q: 4,
            length: 0.005,
            volume: 0.02,
        });
    }

    if (!isOpening) {
        strike(studio, METAL, {
            at: length + 0.02,
            frequency: 2600,
            length: 0.05,
            volume: 0.15,
        });
    }
}

/**
 * One burst of the phone's ringing, `at` (s) in and this long: each bell
 * rings on and on, struck again and again by the hammer swinging between
 * them, so each is hit as the other rings; and the hammer buzzes.
 */
function ringBurst(studio: Studio, at: number, length: number): void {
    const { context, out, now } = studio;
    const start = now + at;

    PHONE_BELLS.forEach((frequency, i) => {
        const gate = context.createGain();
        gate.gain.setValueAtTime(0, start);
        gate.gain.linearRampToValueAtTime(0.18, start + 0.005);
        gate.gain.setValueAtTime(0.18, start + length);
        gate.gain.exponentialRampToValueAtTime(0.0001, start + length + 0.3);
        gate.connect(out);

        // Each strike: up at once, dying away until the next. A sawtooth
        // rises, so it's turned upside down: 0.5 less half of it.
        const struck = context.createGain();
        struck.gain.value = 0.5;
        struck.connect(gate);
        const hammer = context.createOscillator();
        hammer.type = 'sawtooth';
        hammer.frequency.value = PHONE_HAMMER;
        const upsideDown = context.createGain();
        upsideDown.gain.value = -0.5;
        hammer.connect(upsideDown).connect(struck.gain);
        const hammerStart = start + i / (2 * PHONE_HAMMER);
        hammer.start(hammerStart);
        hammer.stop(start + length + 0.35);

        PHONE_GONG.ratios.forEach((ratio, overtone) => {
            const partial = context.createOscillator();
            partial.frequency.value = frequency * ratio;
            const level = context.createGain();
            level.gain.value = PHONE_GONG.gains[overtone];
            partial.connect(level).connect(struck);
            partial.start(start);
            partial.stop(start + length + 0.35);
        });
    });

    hiss(studio, {
        at,
        frequency: 3000,
        q: 1,
        attack: 0.005,
        length,
        volume: 0.015,
    });
}

/**
 * One "woef": a voice that jumps up and falls away, rough (its pitch
 * shudders, and a growl an octave down goes with it), with a breath in it,
 * through a dog's throat (three formants), the lips opening on the w, the
 * chest thumping behind it, and the f breathed out through the teeth at the
 * end.
 */
function woef(studio: Studio, at: number, lift: number): void {
    const { context, out, noise, now } = studio;
    const start = now + at;
    const length = 0.17;

    const voice = context.createOscillator();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(330 * lift, start);
    voice.frequency.linearRampToValueAtTime(600 * lift, start + 0.03);
    voice.frequency.exponentialRampToValueAtTime(300 * lift, start + length);
    const growl = context.createOscillator();
    growl.type = 'sawtooth';
    growl.frequency.setValueAtTime(165 * lift, start);
    growl.frequency.linearRampToValueAtTime(300 * lift, start + 0.03);
    growl.frequency.exponentialRampToValueAtTime(150 * lift, start + length);
    const shudder = new AudioBufferSourceNode(context, {
        buffer: noise,
        loop: true,
    });
    const shudderSpeed = new BiquadFilterNode(context, {
        type: 'lowpass',
        frequency: 70,
    });
    const shudderDepth = new GainNode(context, { gain: 600 * lift });
    shudder.connect(shudderSpeed).connect(shudderDepth);
    shudderDepth.connect(voice.frequency);
    shudderDepth.connect(growl.frequency);
    const breath = context.createBufferSource();
    breath.buffer = noise;
    const breathLevel = context.createGain();
    breathLevel.gain.value = 0.3;
    const throat = context.createGain();
    voice.connect(throat);
    growl.connect(new GainNode(context, { gain: 0.3 })).connect(throat);
    breath.connect(breathLevel).connect(throat);

    const lips = context.createBiquadFilter();
    lips.type = 'lowpass';
    lips.frequency.setValueAtTime(350, start);
    lips.frequency.exponentialRampToValueAtTime(3500, start + 0.035);
    lips.frequency.exponentialRampToValueAtTime(1200, start + length);
    throat.connect(lips);

    const gain = envelope(context, start, 0.01, length, 0.5);
    gain.connect(out);

    for (const [frequency, q, level] of [
        [650, 6, 1],
        [1200, 8, 0.6],
        [2600, 10, 0.25],
    ]) {
        const formant = context.createBiquadFilter();
        formant.type = 'bandpass';
        formant.frequency.value = frequency;
        formant.Q.value = q;
        const formantLevel = context.createGain();
        formantLevel.gain.value = level;
        lips.connect(formant).connect(formantLevel).connect(gain);
    }

    for (const source of [voice, growl]) {
        source.start(start);
        source.stop(start + length + 0.02);
    }

    for (const source of [breath, shudder]) {
        source.start(start, Math.random());
        source.stop(start + length + 0.02);
    }

    thud(studio, { at, frequency: 260, q: 1.5, length: 0.09, volume: 0.5 });

    hiss(studio, {
        at: at + length - 0.02,
        type: 'highpass',
        frequency: 2200,
        attack: 0.01,
        length: 0.07,
        volume: 0.04,
    });
}

/**
 * Something rubbing as it moves, a hinge: it sticks and slips, over and over,
 * from `from` towards `to` slips a second, never quite evenly (now and then
 * it holds a moment longer), and each slip rings in what it's part of (the
 * `resonances`, Hz), as a bow does a violin's body.
 */
function creak(
    { context, out, now }: Studio,
    {
        at = 0,
        length,
        from,
        to,
        volume,
        resonances,
    }: {
        at?: number;
        length: number;
        from: number;
        to: number;
        volume: number;
        resonances: number[];
    },
): void {
    const start = now + at;
    const rate = context.sampleRate;
    const slips = context.createBuffer(1, Math.ceil(rate * length), rate);
    const samples = slips.getChannelData(0);
    // How quickly (s) a slip's grit dies away.
    const grit = 0.0008 * rate;
    let wander = 0;

    for (let t = 0; t < length;) {
        const along = t / length;
        // The pitch wanders, slowly, and sticks now and then.
        wander = 0.9 * wander + 0.1 * (Math.random() * 2 - 1);
        const perSecond = (from + (to - from) * along) * (1 + wander);
        const strength = vary(0.4) * Math.sin(Math.PI * along) ** 0.4;
        const first = Math.floor(t * rate);

        for (let i = 0; i < grit * 4 && first + i < samples.length; i++) {
            samples[first + i] +=
                strength * (Math.random() * 2 - 1) * Math.exp(-i / grit);
        }

        t += (vary(0.15) / perSecond) * (Math.random() < 0.06 ? 2.5 : 1);
    }

    const player = context.createBufferSource();
    player.buffer = slips;
    const gain = context.createGain();
    gain.gain.value = volume * SLIP_LOUDNESS;
    gain.connect(out);

    resonances.forEach((frequency, i) => {
        const body = new BiquadFilterNode(context, {
            type: 'bandpass',
            frequency: frequency * vary(0.05),
            Q: 9,
        });
        const level = new GainNode(context, { gain: 1 / (i + 1) });
        player.connect(body).connect(level).connect(gain);
    });

    player.start(start);
}

/**
 * A held, warm note: two slightly detuned saws, one more to each side, so it
 * fills the space between your ears; softened, opening up as it swells and
 * mellowing again as it fades.
 */
function pad(
    studio: Studio,
    {
        at,
        frequency,
        length,
        volume,
    }: { at: number; frequency: number; length: number; volume: number },
): void {
    const { context, now } = studio;
    const start = now + at;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.4);
    gain.gain.setValueAtTime(volume, start + length / 2);
    gain.gain.linearRampToValueAtTime(0, start + length);
    gain.connect(studio.out);

    for (const detune of [-7, 7]) {
        const soften = new BiquadFilterNode(context, { type: 'lowpass' });
        soften.frequency.setValueAtTime(900, start);
        soften.frequency.linearRampToValueAtTime(2000, start + 0.6);
        soften.frequency.linearRampToValueAtTime(900, start + length);
        const side = new StereoPannerNode(context, {
            pan: Math.sign(detune) * 0.5,
        });
        soften.connect(side).connect(gain);
        const saw = new OscillatorNode(context, {
            type: 'sawtooth',
            frequency,
            detune,
        });
        saw.connect(soften);
        saw.start(start);
        saw.stop(start + length + 0.05);
    }
}

/** A glockenspiel note: the bar, the mallet's tick, and a faint shimmer. */
function glockenspiel(
    studio: Studio,
    {
        at = 0,
        frequency,
        length = 0.6,
        volume,
    }: { at?: number; frequency: number; length?: number; volume: number },
): void {
    strike(studio, GLOCKENSPIEL, { at, frequency, length, volume });
    tone(studio, {
        at,
        frequency: frequency + 2,
        length: length * 0.8,
        volume: volume * 0.3,
    });
    hiss(studio, {
        at,
        type: 'highpass',
        frequency: 5000,
        length: 0.004,
        volume: volume * 0.3,
    });
}

/**
 * Something struck, ringing with its `partials` at `frequency` (Hz), a touch
 * out of tune with each other, as anything real is, so they beat a little;
 * `pan` (-1 left to 1 right) sets it to one side of you.
 */
function strike(
    studio: Studio,
    partials: Partials,
    {
        at = 0,
        frequency,
        length,
        volume,
        pan,
    }: {
        at?: number;
        frequency: number;
        length: number;
        volume: number;
        pan?: number;
    },
): void {
    const onSide = pan === undefined ? studio : toSide(studio, pan);

    partials.ratios.forEach((ratio, i) => {
        if (frequency * ratio > HIGHEST_OVERTONE) {
            return;
        }

        tone(onSide, {
            at,
            frequency: frequency * ratio * (i === 0 ? 1 : vary(0.003)),
            attack: 0.002,
            length: length * partials.decays[i],
            volume: volume * partials.gains[i],
        });
    });
}

/** A note, `at` (s) in: up in `attack`, dying away over `length` (s). */
function tone(
    { context, out, now }: Studio,
    {
        at = 0,
        frequency,
        glideTo,
        attack = 0.005,
        length,
        volume,
    }: {
        at?: number;
        frequency: number;
        /** Where (Hz) its pitch slides to by the end. */
        glideTo?: number;
        attack?: number;
        length: number;
        volume: number;
    },
): void {
    const start = now + at;
    const oscillator = context.createOscillator();
    oscillator.frequency.setValueAtTime(frequency, start);

    if (glideTo) {
        oscillator.frequency.exponentialRampToValueAtTime(
            glideTo,
            start + length,
        );
    }

    const gain = envelope(context, start, attack, length, volume);
    oscillator.connect(gain).connect(out);
    oscillator.start(start);
    oscillator.stop(start + length + 0.05);
}

/** A short puff of filtered noise: a scuff, a thud, a click, a grain. */
function hiss(
    { context, out, noise, rumble, now }: Studio,
    {
        at = 0,
        source = 'noise',
        type = 'bandpass',
        frequency,
        sweepTo,
        q = 1,
        attack = 0.004,
        length,
        volume,
    }: {
        at?: number;
        source?: 'noise' | 'rumble';
        type?: BiquadFilterType;
        frequency: number;
        /** Where (Hz) the filter slides to by the end. */
        sweepTo?: number;
        q?: number;
        attack?: number;
        length: number;
        volume: number;
    },
): void {
    const start = now + at;
    const player = context.createBufferSource();
    player.buffer = source === 'rumble' ? rumble : noise;
    player.playbackRate.value = vary(0.1);
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, start);

    if (sweepTo) {
        filter.frequency.exponentialRampToValueAtTime(sweepTo, start + length);
    }

    filter.Q.value = q;
    const gain = envelope(context, start, attack, length, volume);
    player.connect(filter).connect(gain).connect(out);
    player.start(start, Math.random() * 1.5);
    player.stop(start + length + 0.02);
}

/** A dull low thump: the deep rumble through a low-pass filter. */
function thud(
    studio: Studio,
    options: Omit<Parameters<typeof hiss>[1], 'source' | 'type'>,
): void {
    hiss(studio, { ...options, source: 'rumble', type: 'lowpass' });
}

/** Up to `volume` in `attack` (s), then dying away over `length` (s). */
function envelope(
    context: AudioContext,
    at: number,
    attack: number,
    length: number,
    volume: number,
): GainNode {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(
        volume,
        at + Math.min(attack, length / 2),
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);

    return gain;
}

/** 1, give or take `by` (a share): so no two are quite alike. */
function vary(by: number): number {
    return 1 + (Math.random() * 2 - 1) * by;
}

/** The wind outside and the hum of the office, on and on. */
function startAmbience(
    { context, noise, rumble }: Sources,
    out: AudioNode,
): { setWindowNearness: (nearness: number) => void } {
    // The wind: noise through a low filter that wanders up and down in
    // gusts, duller through the glass the further you are from it.
    const air = context.createBufferSource();
    air.buffer = noise;
    air.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 450;
    filter.Q.value = 3;
    const swell = context.createGain();
    swell.gain.value = 0.7;
    const gusts = gustCurve(context);
    const gust = new AudioBufferSourceNode(context, {
        buffer: gusts,
        loop: true,
    });
    gust.connect(new GainNode(context, { gain: 220 })).connect(
        filter.frequency,
    );
    gust.connect(new GainNode(context, { gain: 0.3 })).connect(swell.gain);
    gust.start(0, Math.random() * GUSTS_REPEAT_AFTER);

    const wind = context.createGain();
    wind.gain.value = WIND_INSIDE;
    const glass = context.createBiquadFilter();
    glass.type = 'lowpass';
    glass.frequency.value = 600;
    air.connect(filter).connect(swell).connect(wind).connect(glass);
    glass.connect(out);
    air.start();

    // Whistling through the window frames: a narrow band of the wind,
    // wandering in pitch.
    const draught = context.createBufferSource();
    draught.buffer = noise;
    draught.loop = true;
    draught.playbackRate.value = 0.9;
    const whistle = context.createBiquadFilter();
    whistle.type = 'bandpass';
    whistle.frequency.value = 850;
    whistle.Q.value = 30;

    // Its pitch rising and falling with the gusts, faster, and wobbling.
    const gustier = new AudioBufferSourceNode(context, {
        buffer: gusts,
        loop: true,
        playbackRate: 2.3,
    });
    gustier
        .connect(new GainNode(context, { gain: 200 }))
        .connect(whistle.frequency);
    gustier.start(0, Math.random() * GUSTS_REPEAT_AFTER);
    const wobble = new OscillatorNode(context, { frequency: 0.31 });
    wobble
        .connect(new GainNode(context, { gain: 40 }))
        .connect(whistle.frequency);
    wobble.start();

    const whistling = context.createGain();
    whistling.gain.value = 0;
    draught.connect(whistle).connect(whistling).connect(out);
    draught.start(0, 1);

    // The office: a mains hum, the lights' faint buzz and the computers'
    // fans.
    const hum = context.createGain();
    hum.gain.value = HUM;
    const humFilter = context.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 300;
    humFilter.connect(hum).connect(out);

    for (const [frequency, volume] of [
        [50, 1],
        [100, 0.5],
        [150, 0.2],
    ]) {
        const mains = context.createOscillator();
        mains.frequency.value = frequency;
        const level = context.createGain();
        level.gain.value = volume;
        mains.connect(level).connect(humFilter);
        mains.start();
    }

    const lights = context.createOscillator();
    lights.type = 'sawtooth';
    lights.frequency.value = 100;
    const buzz = context.createBiquadFilter();
    buzz.type = 'bandpass';
    buzz.frequency.value = 2000;
    const buzzLevel = context.createGain();
    buzzLevel.gain.value = LIGHTS_BUZZ;
    lights.connect(buzz).connect(buzzLevel).connect(out);
    lights.start();

    const fans = context.createBufferSource();
    fans.buffer = rumble;
    fans.loop = true;
    const fanFilter = context.createBiquadFilter();
    fanFilter.type = 'lowpass';
    fanFilter.frequency.value = 400;
    const fanLevel = context.createGain();
    fanLevel.gain.value = FANS;
    fans.connect(fanFilter).connect(fanLevel).connect(out);
    fans.start();

    return {
        setWindowNearness: (nearness) => {
            const now = context.currentTime;
            wind.gain.setTargetAtTime(
                WIND_INSIDE + (WIND_AT_WINDOW - WIND_INSIDE) * nearness,
                now,
                AMBIENCE_SMOOTHING,
            );
            glass.frequency.setTargetAtTime(
                600 + 800 * nearness,
                now,
                AMBIENCE_SMOOTHING,
            );
            whistling.gain.setTargetAtTime(
                WHISTLE_AT_WINDOW * nearness ** 2,
                now,
                AMBIENCE_SMOOTHING,
            );
        },
    };
}

/**
 * How a room echoes a click: the first echoes off the nearest walls, each a
 * short smear rather than a single click (a click would ring like a comb),
 * then, from the first of them on, a hiss swelling in and dying away over
 * `seconds`, its highs sooner than its lows, as the walls and the carpet take
 * them; different in each ear, so it's all round you.
 */
function impulseResponse(
    context: AudioContext,
    {
        seconds,
        brightness,
        reflections,
    }: { seconds: number; brightness: number; reflections: number[] },
): AudioBuffer {
    const rate = context.sampleRate;
    const buffer = context.createBuffer(2, Math.ceil(rate * seconds), rate);
    // Below this (Hz) the echo lasts all of `seconds`; above it, a share.
    const low = 1 - Math.exp((-2 * Math.PI * 1500) / rate);
    const highsLast = 0.3 + 0.5 * brightness;
    const onset = Math.floor(reflections[0] * rate);
    const swell = Math.floor(0.015 * rate);
    const smear = Math.floor(0.0015 * rate);

    for (let channel = 0; channel < 2; channel++) {
        const samples = buffer.getChannelData(channel);
        let lows = 0;

        for (let i = onset; i < samples.length; i++) {
            const t = (i - onset) / rate;
            const white = Math.random() * 2 - 1;
            lows += low * (white - lows);
            // -60 dB by the end, the highs by their share of it.
            const level =
                lows * Math.exp((-6.9 * t) / seconds) +
                (white - lows) *
                    brightness *
                    Math.exp((-6.9 * t) / (seconds * highsLast));
            samples[i] = level * Math.min((i - onset) / swell, 1) * 0.5;
        }

        reflections.forEach((delay, i) => {
            const at = Math.floor(delay * rate);
            // Off one side, then the other, each a little fainter.
            const loudness = ((i + channel) % 2 === 0 ? 1.2 : 0.7) * 0.85 ** i;

            for (let j = 0; j < smear && at + j < samples.length; j++) {
                samples[at + j] +=
                    loudness *
                    (Math.random() * 2 - 1) *
                    Math.sin((Math.PI * j) / smear);
            }
        });
    }

    return buffer;
}

/**
 * Lets the mix through as it is, but rounds off a peak past `ROUNDED_FROM`
 * of full scale, so it never reaches full scale, where it would crackle.
 */
function softCeiling(context: AudioContext): WaveShaperNode {
    const curve = Float32Array.from({ length: 4097 }, (_, i) => {
        const x = i / 2048 - 1;
        const over = Math.abs(x) - ROUNDED_FROM;

        return over <= 0
            ? x
            : Math.sign(x) *
                  (ROUNDED_FROM +
                      (1 - ROUNDED_FROM) *
                          Math.tanh(over / (1 - ROUNDED_FROM)));
    });

    return new WaveShaperNode(context, { curve, oversample: '2x' });
}

/**
 * The wind's gusts, -1 to 1, smoothly from one to the next, never the same
 * twice in `GUSTS_REPEAT_AFTER`: a slow signal, so a low sample rate does.
 */
function gustCurve(context: BaseAudioContext): AudioBuffer {
    const rate = 3000;
    const buffer = context.createBuffer(1, GUSTS_REPEAT_AFTER * rate, rate);
    const samples = buffer.getChannelData(0);
    const peaks = Array.from(
        { length: Math.ceil(GUSTS_REPEAT_AFTER / GUST_LENGTH) },
        () => Math.random() * 2 - 1,
    );
    // Round to the first again, so the loop doesn't jump.
    peaks.push(peaks[0]);

    for (let i = 0; i < samples.length; i++) {
        const along = i / rate / GUST_LENGTH;
        const from = Math.floor(along);
        const ease = (1 - Math.cos(Math.PI * (along - from))) / 2;
        samples[i] = peaks[from] + (peaks[from + 1] - peaks[from]) * ease;
    }

    return buffer;
}

/** Two seconds of white noise, each ear its own. */
function whiteNoise(context: AudioContext): AudioBuffer {
    const buffer = context.createBuffer(
        2,
        context.sampleRate * 2,
        context.sampleRate,
    );

    for (let channel = 0; channel < 2; channel++) {
        const samples = buffer.getChannelData(channel);

        for (let i = 0; i < samples.length; i++) {
            samples[i] = Math.random() * 2 - 1;
        }
    }

    return buffer;
}

/** Two seconds of brown noise: white noise added up, so mostly low. */
function brownNoise(context: AudioContext): AudioBuffer {
    const buffer = context.createBuffer(
        2,
        context.sampleRate * 2,
        context.sampleRate,
    );

    for (let channel = 0; channel < 2; channel++) {
        const samples = buffer.getChannelData(channel);
        let last = 0;

        for (let i = 0; i < samples.length; i++) {
            last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
            samples[i] = last * 3.5;
        }
    }

    return buffer;
}
