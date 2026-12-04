import * as THREE from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { blobShadow } from './blob-shadow';
import { gpuTimer } from './gpu-timer';
import { buildLevel } from './build-level';
import type { Collider, Door } from './build-level';
import { SWEET_SPOT, SWEET_SPOT_REACH } from './darts';
import type { DartLanding, DartsEvent } from './darts';
import { ELF_HATS } from './elf-hats';
import { firstInTheWay, isAimedAt, markAsYou, PICK_UP_REACH } from './pick-up';
import { warmReflections } from './reflections';
import { buildSanta, MIRROR_ONLY, SANTA_BODY } from './santa';
import type { PassageEvent } from './secret-passage';
import { hardShadows } from './shadow-filter';
import { readHome } from './sh3d';
import { createGameSounds } from './sounds';
import type { Acoustics, GameSounds, PlayOptions, SoundName } from './sounds';
import { warmGrade } from './warm-grade';

const EYE_HEIGHT = 1.65;
/**
 * How far (radians) you turn for every pixel the mouse moves, captured: as
 * three's PointerLockControls turn you.
 */
const MOUSE_SENSITIVITY = 0.002;
/**
 * On a touch screen, how far (radians) you turn for every pixel a finger
 * drags: more than the mouse, as a screen is only so wide.
 */
const TOUCH_SENSITIVITY = 0.004;
/** Pushed this far (of the whole way) the stick on a touch screen runs. */
const STICK_RUNS = 0.95;
/** Pushed this far at the throwing line, the stick steps you off it. */
const STICK_STEPS_OFF = 0.5;
const BODY_RADIUS = 0.25;
const WALK_SPEED = 2.2;
const RUN_SPEED = 4.5;
/**
 * A jump, on Space: this high (m), enough to get up onto a desk or a table,
 * pulled back down this hard (m/s²), a little harder than real gravity, so
 * it's a quick hop rather than a float.
 */
const JUMP_HEIGHT = 1;
const GRAVITY = 20;
/**
 * Crouching, toggled with C: your eyes this high (m), low enough to see
 * under a table, getting there in about this many seconds. Crouched you
 * creep at this speed (m/s), and can't run or jump.
 */
const CROUCH_EYE_HEIGHT = 0.8;
const CROUCH_SECONDS = 0.12;
const CROUCH_SPEED = 1.1;
/** Crouched, you go this far (m) between footsteps, and this quietly. */
const CROUCH_STRIDE = 0.5;
const CROUCH_STEP_VOLUME = 0.5;
/** What's at most this much (m) higher than your feet you step up onto. */
const STEP_UP = 0.15;
/**
 * How far (m) past the edge of what you stand on your middle can be before
 * you drop off it.
 */
const FOOTING = 0.12;
/**
 * How far (m) into something you may still be after being pushed out of it
 * and count as fitting there: what pushing out leaves over, not a gap too
 * narrow for you.
 */
const FIT_SLACK = 0.01;
/**
 * How close (m) your eyes get to the ceiling when you jump: a little more
 * than the camera's near plane reaches, so it never cuts through it.
 */
const HEAD_ABOVE_EYES = 0.15;
/** How far (m) you go between footsteps, walking and running. */
const WALK_STRIDE = 0.75;
const RUN_STRIDE = 1.1;
/** Coming down faster than this (m/s) you hear yourself land. */
const LANDING_SPEED = 3;
/** Standing higher than this (m) you're on a desk or a table: it knocks. */
const ON_FURNITURE = 0.3;
/** How loud Santa's bells are walking, and running. */
const BELLS_WALKING = 0.5;
const BELLS_RUNNING = 1;
/** Within this (m) the wind outside grows louder towards a window. */
const WIND_REACH = 4;
/**
 * Within this (m) of a hat still to find you hear it glitter, every this
 * many seconds, louder the closer you are.
 */
const HAT_GLITTER_REACH = 3;
const HAT_GLITTER_EVERY = 1.4;
/**
 * Where the walls are, on average, closer than this (m) round you, you're in
 * a booth; closer than this, a room of its own; further, the open office.
 */
const BOOTH_SIZE = 1;
const ROOM_SIZE = 3.5;
/** How high (m) a door's sounds come from: its handle, its hinges. */
const DOOR_SOUND_HEIGHT = 1;
/** A door swinging this fast (rad/s) creaks or bumps as loud as it gets. */
const DOOR_LOUDEST_SPEED = 4;
/** A door hitting its stop faster than this (rad/s) bumps audibly. */
const DOOR_BUMP_SPEED = 0.6;
/** Seconds it takes to get to full speed, or to stop. */
const SPEED_SMOOTHING = 0.08;
/** How close (beyond your body) you touch a door's leaf to push it. */
const DOOR_CONTACT = 0.08;
/** Within this (beyond its width) of a door you keep it from closing. */
const DOOR_REACH = 1;
/** Seconds after you've walked away before the closer pulls it shut. */
const DOOR_CLOSES_AFTER = 1.5;
/** Radians either way a door swings to its stop (about 100°). */
const DOOR_STOP = 1.75;
/** How quickly a swing dies down: lower is floppier. */
const DOOR_DAMPING = 1.1;
/** How much faster than you a door swings when you shove it. */
const DOOR_PUSH = 1.4;
/** Share of its speed a door keeps bouncing off its stop, or off you. */
const DOOR_BOUNCE = 0.4;
/** How hard the closer pulls a door back to shut. */
const DOOR_CLOSER = 2.2;
/** Holding the button on a door, you pull it shut this fast (rad/s). */
const DOOR_PULL_SPEED = 3;
/** Shut and slow enough: it clicks closed and stays. */
const DOOR_LATCH = 0.04;
const LEAF_THICKNESS = 0.05;
/**
 * How far (m) you see: far enough for the tall flat in the west, and for the
 * furthest clouds (see sky.ts) from the far end of the office.
 */
const VIEW_DISTANCE = 300;
/**
 * How sharp the picture is drawn at most: at the screen's own pixel density,
 * up to this (sharper costs a lot of lighting work for little you can see),
 * and in all no more pixels than this, however big the frame is: full screen
 * on a big monitor is drawn a little softer and stretched, not slower. About
 * as many as a 1080p screen has.
 */
const MAX_PIXEL_RATIO = 1.5;
const MAX_PIXELS = 1920 * 1080;
/**
 * About the most frames a second it draws: a faster screen (120 Hz, 144 Hz)
 * skips refreshes, rather than spend the GPU, and the fans, on more. Always
 * every so many refreshes, evenly (60 a second at 120 Hz, 72 at 144 Hz),
 * never now one and now two, which would judder as you turn.
 * A refresh this much (ms) early still draws, as refreshes come unevenly.
 */
const MAX_FPS = 75;
/** How many refreshes the screen's rate is taken from, the middle one of them. */
const REFRESH_SAMPLES = 15;
const FRAME_EARLY_SLACK = 2;
/**
 * The most time (s) one frame moves the world on: a longer frame (a
 * background tab) would let you, a door or a dart tunnel through a wall.
 */
const LONGEST_STEP = 0.05;
/**
 * Paused (the mouse let go: the pause screen, or before you start), the
 * office behind the pause screen only has to look alive, with its snow and
 * twinkling lights: it's drawn this many times a second, sparing the GPU,
 * the fans and the battery. A change of size draws it again at once. No
 * fewer than one `LONGEST_STEP` apart, or it would all move in slow motion.
 */
const PAUSED_FPS = 1 / LONGEST_STEP;
/**
 * A machine that can't keep up draws a little less sharp, and sharper again
 * once it has room: measured every second, below the first share of the
 * frame rate it aims for it steps the sharpness down, to no softer than this
 * pixel ratio; at the second, two checks running, it steps back up, but not
 * to where it was too slow, until that's this long (s) ago. A step down is
 * as big as the frames are slow (the work grows with the pixels, so with
 * the square of the sharpness), but at least the step up and at most the
 * biggest step; after a step, the frames count again after this long (s).
 */
const TOO_SLOW_SHARE = 0.95;
const ROOMY_SHARE = 0.97;
const SHARPNESS_CHECK = 1;
const SHARPNESS_STEP = 0.1;
const BIGGEST_STEP_DOWN = 0.3;
const SHARPNESS_SETTLE = 0.5;
const MIN_PIXEL_RATIO = 0.5;
const TOO_SLOW_FORGOTTEN_AFTER = 30;
/** A step down helped if the frames came at least this much faster. */
const STEP_DOWN_HELPS = 1.08;
/**
 * The frame rate it aims for: the screen's own, as the fastest the frames
 * have come in a check, but at least this (a machine that never got faster
 * can't tell a faster screen), and never more than it draws (see `MAX_FPS`).
 */
const AIMED_FPS_LEAST = 60;
/**
 * Where the GPU times its own work (see gpu-timer.ts), that keeps the frame
 * rate from stepping for nothing: down only if the GPU was busy for at
 * least this share of the slow frames (else something else holds it up, and
 * fewer pixels won't help), up only if the sharper picture, with its extra
 * pixels, would still take the GPU less than this (ms). It never steps on
 * its own: its time can include other work on the GPU (another tab, a video
 * call), and then it only holds back. With fewer frames timed than this in a
 * check, the frame rate alone decides.
 */
const GPU_BOUND_SHARE = 0.75;
const GPU_ROOMY_MS = 11;
const FEWEST_TIMED_FRAMES = 10;
/**
 * For this long (s) after starting, or after the frame changes size (full
 * screen), the frames are slow for other reasons (shaders being built,
 * shadows drawn for the first time, pictures made anew): they don't count.
 */
const SETTLE_SECONDS = 3;
/**
 * While a door swings, only the shadows that could show it are drawn again:
 * a lamp's if the door is within its reach and this much (m) more, the
 * moon's if the door is this close (m) to a window.
 */
const SHADOW_REACH_MARGIN = 1.5;
const MOONLIT_REACH = 5;
/**
 * A door's shadow is drawn again once it has turned this far (radians, about
 * a tenth of a degree) since it last was: not while it stands open, still.
 */
const DOOR_SHADOW_STEP = 0.002;
/** Your own shadow: this wide round (m), and gone from this high (m) up. */
const SANTA_SHADOW_RADIUS = 0.42;
const SANTA_SHADOW_FADES_AT = 1.5;
/** Edge smoothing, now that the picture is drawn off screen first. */
const MSAA_SAMPLES = 4;
/**
 * Ambient occlusion, the soft dark in corners, under desks and where things
 * meet: how far (m) round a point it looks for what hides it from the room's
 * light, how many directions it tries, and how strong the result is.
 */
const AO_RADIUS = 0.5;
const AO_SAMPLES = 12;
const AO_STRENGTH = 1;
/** AO is a soft blur, so a quarter of the pixels look the same, for less. */
const AO_RESOLUTION = 0.5;
/**
 * The soft glow lights give off into the air round them, cosy on a winter
 * night, wide and soft as through a 2000s film's diffusion filter: what's
 * brighter than this (the bulbs, flames, lamps, lit windows and the white
 * right under a lamp) glows, this strongly and this widely. A glow is a
 * blur, so it's worked out on a quarter of the pixels, or less.
 */
const BLOOM_THRESHOLD = 0.78;
const BLOOM_STRENGTH = 0.6;
const BLOOM_RADIUS = 0.8;
const BLOOM_RESOLUTION = 0.5;
/** A touch brighter overall, now that the room's own light is dimmer. */
const EXPOSURE = 1.1;
/** How strongly the shiny decorations reflect their warm surroundings. */
const REFLECTIONS = 1;
/**
 * A real mirror draws the office a second time, as seen in it: at this share
 * of the screen's pixels, and only within this far (m) of it. Further off it
 * shows its plain glass, and costs nothing.
 */
const MIRROR_RESOLUTION = 0.5;
const MIRROR_REACH = 7;
/**
 * What you click to pat the shiba: its head, and the Santa hat on it, in a
 * box this much (m) bigger all round.
 */
const SHIBA_HIT_MARGIN = 0.03;
/**
 * How far off (radians) a thrown dart goes, round where you aim: standing
 * still, this little; more for every m/s you're moving, and a lot more in
 * the air.
 */
const DART_WOBBLE = 0.005;
const DART_WOBBLE_MOVING = 0.006;
const DART_WOBBLE_FLYING = 0.03;
/**
 * At the throwing line, holding darts, your aim sways, slowly, the way a
 * hand held up does: up to this far (radians) each way, more again by this
 * share at full power, as the arm drawn back tires. It sways in (and out)
 * over this long (s).
 */
const AIM_SWAY = 0.012;
const AIM_SWAY_CHARGED = 0.6;
const AIM_SWAY_FADES = 0.5;
/**
 * A right click this close (m) to the throwing line takes you to it, and
 * from it this far (m) back: walking there at this speed (m/s), and taking
 * from this to this long (s) however near or far it is.
 */
const LINE_REACH = 4;
/** At the throwing line, any of these (a walk key) steps you off it, too. */
const WALK_KEYS = [
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
];
const STEP_OFF_THE_LINE = 0.5;
const TO_THE_LINE_SPEED = 2.5;
const QUICKEST_TO_THE_LINE = 0.35;
const SLOWEST_TO_THE_LINE = 1.2;
/** What a dart coming down sounds like, by what it hit. */
const DART_SOUNDS: Record<DartLanding['hit'], SoundName> = {
    board: 'dartHit',
    bounce: 'dartBounce',
    lies: 'dartLand',
};
/**
 * Keys the page would act on itself while the mouse is captured: Space and
 * the arrows scroll it, Tab moves to a link or a button and Enter (or Space)
 * follows or presses it, which could take you away mid hunt. Not Esc: the
 * browser lets the mouse go with it.
 */
const PAGE_KEYS = [
    'Space',
    'Tab',
    'Enter',
    'NumpadEnter',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'PageUp',
    'PageDown',
    'Home',
    'End',
];

export type OfficeGame = {
    /**
     * How long (ms) you've been hunting elf hats: only while the mouse is
     * captured, so a pause doesn't count, and no more once you have them all.
     */
    elapsedMs: () => number;
    /** Captures the mouse, so you can look around. */
    lock: () => void;
    /** Lets the mouse go, as Esc does: for a screen over the game. */
    release: () => void;
    /** How many elf hats there are to find. */
    elfHatsTotal: number;
    /**
     * Calls `draw` with the picture right after each frame is drawn, while
     * it's still there to copy (a recording of the run); null stops it.
     */
    onFrameDrawn: (draw: ((view: HTMLCanvasElement) => void) | null) => void;
    /** The game's sound, to record: null before it has started. */
    recordingSound: () => MediaStream | null;
    isMuted: () => boolean;
    setMuted: (isMuted: boolean) => void;
    /**
     * The controls on a touch screen, in place of the keyboard and mouse;
     * they do nothing while paused. Only for a game started with `isTouch`.
     */
    touch: TouchControls;
    dispose: () => void;
};

export type TouchControls = {
    /**
     * The stick: `sideways` to the right and `forward`, each -1 to 1, as far
     * as it's pushed. Pushed all the way you run; 0, 0 stands still.
     */
    move: (sideways: number, forward: number) => void;
    /** A finger dragged this far (CSS px) across the view: you look round. */
    look: (dx: number, dy: number) => void;
    /** A tap on the view: takes or pats what's under the crosshair. */
    tap: () => void;
    /**
     * The action button held down or let go: as the mouse button, it takes
     * what's under the crosshair, holds a door shut, or charges a throw and
     * throws it.
     */
    use: (isDown: boolean) => void;
    /** Jump, as long as it's held. */
    jump: (isDown: boolean) => void;
    /** Crouch, or stand up again. */
    crouch: () => void;
    /** To the throwing line, or off it: as a right click. */
    toOrOffTheLine: () => void;
};

export type OfficeGameEvents = {
    onLockChange: (isLocked: boolean) => void;
    /**
     * The browser wouldn't capture the mouse: it doesn't, for a moment,
     * right after you let it go with Esc. `isUnsupported` when it never
     * can (a phone or a tablet, without the Pointer Lock API).
     */
    onLockRefused: (isUnsupported: boolean) => void;
    /** You found the hidden phone, or put it back where it belongs. */
    onSecretPassage: (event: PassageEvent) => void;
    /**
     * You took an elf hat: now you have this many of `total`, with the
     * clock at `elapsedMs` as you took it. On the last hat that's your time,
     * passed along here rather than asked of the game afterwards.
     */
    onElfHatFound: (found: number, total: number, elapsedMs: number) => void;
    /**
     * You came close to an elf hat for the first time, or to one under a
     * table, that you have to crouch for.
     */
    onElfHatNear: (isUnderneath: boolean) => void;
    /** You clicked the shiba's head on the wall. */
    onShibaClicked: () => void;
    /** Near the dartboard, taking darts or throwing them. */
    onDarts: (event: DartsEvent) => void;
    /**
     * The throwing line came within reach, or went out of it (at the line,
     * it's in reach): for a button to step up to it, on a touch screen.
     */
    onLineInReach?: (isInReach: boolean) => void;
    /** Crouched, or standing up again: for the button on a touch screen. */
    onCrouchChange?: (isCrouching: boolean) => void;
    /**
     * The graphics card dropped the picture (a driver reset, say): the game
     * has stopped, clock and all, and has to be built again to go on.
     */
    onGraphicsLost: () => void;
};

/**
 * Loads a Sweet Home 3D plan and lets you walk through it in first person:
 * the mouse looks, WASD or the arrows walk and Shift runs.
 */
export async function startOfficeGame(
    container: HTMLElement,
    /** The map, being fetched: see `fetchMap`. */
    mapRequest: Promise<Response>,
    events: OfficeGameEvents,
    /** Aborted when no one waits for the office any more: it stops building. */
    signal?: AbortSignal,
    /**
     * Played on a touch screen: there's no mouse to capture, so `lock` and
     * `release` start and pause the game themselves, and `touch` walks and
     * looks round in place of the keyboard and mouse.
     */
    isTouch = false,
): Promise<OfficeGame> {
    const response = await mapRequest;

    if (!response.ok) {
        throw new Error(`The map could not be fetched (${response.status}).`);
    }

    const map = await response.arrayBuffer();
    signal?.throwIfAborted();
    const level = buildLevel(readHome(map));

    // Left while it was built: no graphics made for it.
    if (signal?.aborted) {
        level.dispose();
        signal.throwIfAborted();
    }
    // Before anything is drawn, so every material is built with it.
    hardShadows();

    // No smoothing of its own: all it ever shows is the finished picture, which
    // is smoothed as it's drawn (see `MSAA_SAMPLES`).
    const renderer = new THREE.WebGLRenderer({ antialias: false });
    // Shader errors are looked for while developing only: asking makes each
    // new shader wait for the graphics card, a hitch as the office first
    // shows.
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    // three.js takes any lost or restored event at its word, so a made-up
    // one typed into the console would stop the drawing, or draw the office
    // half. Only the browser's own get through (capturing, so before it).
    for (const type of ['webglcontextlost', 'webglcontextrestored']) {
        renderer.domElement.addEventListener(
            type,
            (event) => {
                if (!event.isTrusted) {
                    event.stopImmediatePropagation();
                }
            },
            true,
        );
    }
    /**
     * How sharp the picture is drawn, as a share of the sharpest it may be
     * for the frame's size (see `MAX_PIXELS`): turned down while the frames
     * come too slowly, and up again when they come easily.
     */
    let sharpness = 1;
    /** The sharpest pixel ratio a frame this big (CSS pixels) may have. */
    const sharpestFor = (width: number, height: number): number =>
        Math.min(
            window.devicePixelRatio,
            MAX_PIXEL_RATIO,
            Math.sqrt(MAX_PIXELS / (width * height)),
        );
    const pixelRatioFor = (
        width: number,
        height: number,
        share = sharpness,
    ): number => Math.max(sharpestFor(width, height) * share, MIN_PIXEL_RATIO);
    const gpu = gpuTimer(renderer.getContext() as WebGL2RenderingContext);
    // Bright lamps roll off into a warm glow instead of clipping to white,
    // while dark paint (the green walls) keeps its colour, not going black.
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    renderer.shadowMap.enabled = true;
    // The lights stand still and so does nearly everything else: shadows are
    // drawn once, and again only while a door swings, and then only the
    // lights' it's in reach of (see `redrawShadowsNear`).
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    const shadowLights = lightsWithShadows(level.scene);
    /** Each door's angle when its shadow was last drawn. */
    const shadowDrawnAt = new Map<Door, number>();
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, VIEW_DISTANCE);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = level.start.rotationY;

    const player = new THREE.Vector2(level.start.x, level.start.z);
    pushOut(player, level.colliders);
    camera.position.set(player.x, EYE_HEIGHT, player.y);

    const sounds = createGameSounds();
    /**
     * How near a window the wind was last set to sound (see `listen`): null
     * to set it again, as the sound wakes, whether you've moved or not.
     */
    let windowNearnessHeard: number | null = null;
    /**
     * Whether the mouse is captured, and you play: only ever changed by the
     * browser's own word that it is, or isn't, never by an event a script on
     * the page made up (see `isTrusted`), so a script can't play for you.
     */
    let isLocked = false;
    /** The mouse was asked for, and the browser hasn't said yes or no yet. */
    let isAskingForLock = false;
    const lockRefused = (): void => {
        if (isAskingForLock) {
            isAskingForLock = false;
            // Still paused, so still quiet: asking woke the sound.
            sounds.sleep();
            events.onLockRefused(false);
        }
    };
    // Some browsers say no only this way, without a promise to reject.
    const onPointerLockError = (event: Event): void => {
        if (event.isTrusted) {
            lockRefused();
        }
    };
    document.addEventListener('pointerlockerror', onPointerLockError);
    const onPointerLockChange = (event: Event): void => {
        if (!event.isTrusted) {
            return;
        }

        setPlaying(document.pointerLockElement === renderer.domElement);
    };
    /**
     * Playing from now on, or paused: as the mouse is captured or let go,
     * or, on a touch screen, as you start or pause.
     */
    const setPlaying = (isPlaying: boolean): void => {
        isLocked = isPlaying;

        if (isLocked) {
            isAskingForLock = false;
            sounds.wake();
            windowNearnessHeard = null;
            events.onLockChange(true);

            return;
        }

        // Paused (Esc, or another tab, which lets the mouse go too), it's
        // quiet, and you stand still: no gliding on behind the pause screen.
        keys.clear();
        stick.set(0, 0);
        velocity.set(0, 0);
        heldShut = null;
        sounds.sleep();
        level.darts?.cancel();
        // Drawn paused at once, without the dart that was in your hand.
        isRedrawDue = true;
        events.onLockChange(false);
    };
    document.addEventListener('pointerlockchange', onPointerLockChange);
    /** Pauses: lets the mouse go, which pauses, or on a touch screen at once. */
    const stopPlaying = (): void => {
        if (!isLocked) {
            return;
        }

        if (isTouch) {
            setPlaying(false);
        } else {
            document.exitPointerLock();
        }
    };
    // Another tab or app lets a captured mouse go, which pauses; on a touch
    // screen, nothing does that by itself.
    const onVisibilityChange = (): void => {
        if (document.hidden && isTouch) {
            stopPlaying();
        }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    // The office can't be drawn again as it was once the graphics card has
    // let go of it: the game stops (paused, so the clock does too) and says
    // so, instead of running on blank, or half drawn after it comes back.
    const onContextLost = (event: Event): void => {
        if (!event.isTrusted) {
            return;
        }

        renderer.setAnimationLoop(null);
        stopPlaying();
        events.onGraphicsLost();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    // The mouse looks round while it's captured, up and down no further
    // than straight up and straight down.
    const looking = new THREE.Euler(0, 0, 0, 'YXZ');
    const turn = (dx: number, dy: number, sensitivity: number): void => {
        looking.setFromQuaternion(camera.quaternion);
        looking.y -= dx * sensitivity;
        looking.x = THREE.MathUtils.clamp(
            looking.x - dy * sensitivity,
            -Math.PI / 2,
            Math.PI / 2,
        );
        camera.quaternion.setFromEuler(looking);
    };
    const onMouseMove = (event: MouseEvent): void => {
        if (!event.isTrusted || !isLocked) {
            return;
        }

        turn(event.movementX, event.movementY, MOUSE_SENSITIVITY);
    };

    const keys = new Set<string>();
    /**
     * Where the stick on a touch screen is pushed: x to the right, y
     * forward, each -1 to 1.
     */
    const stick = new THREE.Vector2();
    /** Where your eyes are (m) standing up, also while you crouch. */
    let eyeHeight = EYE_HEIGHT;
    let isCrouching = false;
    /** At the throwing line, by a right click: you can't walk off it. */
    let isAtTheLine = false;
    /** What part of the dartboard you aim at, holding a dart: told on change. */
    let aimedAtOnBoard: string | null = null;
    /**
     * How much your aim sways now (0 to 1, by `AIM_SWAY`), for how long (s)
     * it has, the power of the throw being charged, if any, and the turn
     * it adds to how you look this frame, taken off again once it's drawn.
     */
    let swaying = 0;
    let swaySeconds = 0;
    let charged = 0;
    const sway = new THREE.Quaternion();
    /**
     * On your way to the throwing line, or off it: from where to where (m),
     * for how long (s) and how far along that you are; on the way there,
     * turning from how you looked to facing the board.
     */
    let toTheLine: {
        from: THREE.Vector2;
        to: THREE.Vector2;
        seconds: number;
        along: number;
        fromLook: THREE.Quaternion;
        toLook: THREE.Quaternion | null;
    } | null = null;
    /** How far down you are, 0 standing to 1 crouched: on the way, between. */
    let crouch = 0;
    /** How fast (m/s) you're going up, in a jump, or down again. */
    let upwardSpeed = 0;
    /**
     * Where your eyes are (m), into `at`: over where you stand, as high as
     * you stand, jump or crouch. Worked out from where the game has you, not
     * read off the camera, which a script on the page could move.
     */
    const eyesOf = (at: THREE.Vector3): THREE.Vector3 =>
        at.set(
            player.x,
            eyeHeight - crouch * (EYE_HEIGHT - CROUCH_EYE_HEIGHT),
            player.y,
        );
    const onKeyDown = (event: KeyboardEvent): void => {
        if (!event.isTrusted || !isLocked) {
            return;
        }

        // Space jumps and the arrows walk; none of the page's keys scrolls
        // it, or reaches a link or a button. A shortcut (with Ctrl, Cmd or
        // Alt) still does what the browser or the system makes of it.
        if (isPageKey(event)) {
            event.preventDefault();
        }

        if (event.code === 'KeyC' && !event.repeat) {
            toggleCrouch();
        }

        if (event.code === 'KeyM' && !event.repeat) {
            // Remembered in `lib/sound-setting`, which tells the menus.
            sounds.setMuted(!sounds.isMuted());
        }

        // Walking away is what anyone tries first, to leave the line: you
        // just walk off it, the way you pressed.
        if (
            isAtTheLine &&
            !toTheLine &&
            !event.repeat &&
            WALK_KEYS.includes(event.code)
        ) {
            walkOffTheLine();
        }

        keys.add(event.code);
    };
    const toggleCrouch = (): void => {
        isCrouching = !isCrouching;
        sounds.play(isCrouching ? 'crouch' : 'standUp');
        events.onCrouchChange?.(isCrouching);
    };
    /** At the line, walking: you're off it, the way you went. */
    const walkOffTheLine = (): void => {
        isAtTheLine = false;
        events.onDarts({ kind: 'offTheLine' });
    };
    const onKeyUp = (event: KeyboardEvent): void => {
        if (!event.isTrusted) {
            return;
        }

        // A button pressed with Space goes off as it comes up.
        if (isLocked && isPageKey(event)) {
            event.preventDefault();
        }

        keys.delete(event.code);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);

    // A click takes the phone, the elf hat or the darts under the crosshair,
    // or pats the shiba's head, if it's within reach; or, holding darts,
    // throws one.
    const aim = new THREE.Raycaster();
    const shibaBox = level.shibaHead
        ? new THREE.Box3()
              .setFromObject(level.shibaHead)
              .expandByScalar(SHIBA_HIT_MARGIN)
        : null;
    const aimFrom = new THREE.Vector3();
    const aimAlong = new THREE.Vector3();
    /**
     * Points `aim` from your eyes the way you look, as last drawn: from
     * where the game has you (see `eyesOf`), so everything you click is in
     * reach of where you really stand, wherever the camera may have been
     * moved to.
     */
    const aimFromYourEyes = (): void => {
        aim.set(
            eyesOf(aimFrom),
            aimAlong.set(0, 0, -1).transformDirection(camera.matrixWorld),
        );
        // For the sprites in the scene, which face it.
        aim.camera = camera;
    };
    const onMouseDown = (event: MouseEvent): void => {
        if (!event.isTrusted || !isLocked) {
            return;
        }

        if (event.button === 2) {
            toOrOffTheLine();

            return;
        }

        if (event.button === 0) {
            pressUse();
        }
    };
    /**
     * The mouse button, or the action button on a touch screen, pressed:
     * takes or pats what's under the crosshair; else holds a door shut, or
     * charges a throw, until it's let go.
     */
    const pressUse = (): void => {
        sounds.wake();
        aimFromYourEyes();

        if (takeAimedAt()) {
            return;
        }

        // A door within reach: you hold it, pulling it shut, until you let go.
        const door = doorAimedAt();

        if (door) {
            heldShut = door;

            return;
        }

        // Holding darts, the button down charges a throw; up throws it.
        level.darts?.charge();
    };
    /**
     * Takes the phone, the elf hat or the darts under the crosshair (`aim`),
     * or pats the shiba's head; says whether there was one.
     */
    const takeAimedAt = (): boolean => {
        if (level.secretPassage?.click(aim, level.scene) === 'phoneFound') {
            sounds.play('pickUp');
            events.onSecretPassage('phoneFound');

            return true;
        }

        const found = level.elfHats.click(aim, level.scene);

        if (found !== null) {
            hatsFoundSoFar = found;
            // A semitone higher with every hat.
            sounds.play(found === ELF_HATS ? 'allHatsFound' : 'hatFound', {
                pitch: 2 ** ((found - 1) / 12),
            });
            events.onElfHatFound(
                found,
                ELF_HATS,
                Math.round(huntSeconds * 1000),
            );

            return true;
        }

        // At the line, with nothing in your hand, a click calls them back.
        const taken =
            (isAtTheLine && !toTheLine ? level.darts?.recall() : null) ??
            level.darts?.take(aim, level.scene) ??
            null;

        if (taken !== null) {
            sounds.play('dartsTaken');
            events.onDarts({ kind: 'taken', ...taken });

            return true;
        }

        if (
            level.shibaHead &&
            shibaBox &&
            isAimedAt(aim, level.scene, level.shibaHead, shibaBox)
        ) {
            sounds.play(
                'bark',
                heardFrom(
                    level.shibaHead.getWorldPosition(new THREE.Vector3()),
                ),
            );
            events.onShibaClicked();

            return true;
        }

        return false;
    };
    /** The door you're holding shut, the button down on it; null if none. */
    let heldShut: Door | null = null;
    /** The door under the crosshair, within reach, with nothing in the way. */
    const doorAimedAt = (): Door | null => {
        const hit = firstInTheWay(aim, level.scene, [], PICK_UP_REACH);

        for (let at = hit?.object ?? null; at; at = at.parent) {
            const door = level.doors.find(({ swing }) => swing === at);

            if (door) {
                return door;
            }
        }

        return null;
    };
    const onMouseUp = (event: MouseEvent): void => {
        if (!event.isTrusted) {
            return;
        }

        if (event.button === 0) {
            letGoOfUse();
        }
    };
    /**
     * The mouse button, or the action button, let go: of a door held shut,
     * and, playing, it throws a charged dart.
     */
    const letGoOfUse = (): void => {
        heldShut = null;

        if (!isLocked) {
            return;
        }

        const wobble =
            DART_WOBBLE +
            DART_WOBBLE_MOVING * velocity.length() +
            (isOnGround ? 0 : DART_WOBBLE_FLYING);
        // Only standing at the line, not on the way there or off it.
        level.darts?.release(wobble, [santa.object], isAtTheLine && !toTheLine);
    };
    /**
     * Walks up to the throwing line, turning to face the board, if it's near
     * enough, and stays there; or, there already, steps back off it again.
     * (A walk key leaves it too, walking.)
     */
    const toOrOffTheLine = (): void => {
        const darts = level.darts;

        if (!darts || toTheLine) {
            return;
        }

        const isGoingOff = isAtTheLine;

        if (!isGoingOff && player.distanceTo(darts.line) > LINE_REACH) {
            return;
        }

        const { middle } = darts;
        const to = isGoingOff
            ? player
                  .clone()
                  .add(
                      new THREE.Vector2(
                          player.x - middle.x,
                          player.y - middle.z,
                      ).setLength(STEP_OFF_THE_LINE),
                  )
            : darts.line.clone();
        const facing = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
                Math.atan2(
                    middle.y - camera.position.y,
                    Math.hypot(middle.x - to.x, middle.z - to.y),
                ),
                Math.atan2(to.x - middle.x, to.y - middle.z),
                0,
                'YXZ',
            ),
        );
        isAtTheLine = true;
        velocity.set(0, 0);
        toTheLine = {
            from: player.clone(),
            to,
            seconds: THREE.MathUtils.clamp(
                player.distanceTo(to) / TO_THE_LINE_SPEED,
                QUICKEST_TO_THE_LINE,
                SLOWEST_TO_THE_LINE,
            ),
            along: 0,
            fromLook: camera.quaternion.clone(),
            toLook: isGoingOff ? null : facing,
        };
        events.onDarts(
            isGoingOff
                ? { kind: 'offTheLine' }
                : { kind: 'toTheLine', holding: darts.holding() },
        );
    };
    // In the game, a right click is for the throwing line, not a menu (nor,
    // on a touch screen, is holding a finger down).
    const onContextMenu = (event: MouseEvent): void => {
        if (event.isTrusted && isLocked) {
            event.preventDefault();
        }
    };
    document.addEventListener('contextmenu', onContextMenu);

    // On a touch screen the browser makes up mouse events from taps, which
    // would take things twice, or from wherever a menu was tapped: the
    // controls on screen do it all there.
    if (!isTouch) {
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mousedown', onMouseDown);
        document.addEventListener('mouseup', onMouseUp);
    }

    const touch: TouchControls = {
        move: (sideways, forward) => {
            if (!isLocked) {
                return;
            }

            stick.set(sideways, forward).clampLength(0, 1);

            // Pushed away from the board, as a walk key: off the line.
            if (
                isAtTheLine &&
                !toTheLine &&
                stick.length() >= STICK_STEPS_OFF
            ) {
                walkOffTheLine();
            }
        },
        look: (dx, dy) => {
            if (isLocked) {
                turn(dx, dy, TOUCH_SENSITIVITY);
            }
        },
        tap: () => {
            if (!isLocked) {
                return;
            }

            sounds.wake();
            aimFromYourEyes();
            takeAimedAt();
        },
        use: (isDown) => {
            if (!isDown) {
                letGoOfUse();
            } else if (isLocked) {
                pressUse();
            }
        },
        jump: (isDown) => {
            if (isDown && isLocked) {
                keys.add('Space');
            } else {
                keys.delete('Space');
            }
        },
        crouch: () => {
            if (isLocked) {
                toggleCrouch();
            }
        },
        toOrOffTheLine: () => {
            if (isLocked) {
                toOrOffTheLine();
            }
        },
    };

    // Drawn in four steps: the scene, smoothed and with its depth kept; the
    // ambient occlusion laid over it, unsmoothed, into a picture of its own
    // (smoothing a full-screen copy costs more than all the rest); the lights'
    // glow added onto that picture; and the tone mapping, colour space and
    // warm grade, last, onto the screen.
    const scenePicture = new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        samples: MSAA_SAMPLES,
        depthTexture: new THREE.DepthTexture(1, 1),
    });
    const shadedPicture = new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
    });
    const ambientOcclusion = new GTAOPass(level.scene, camera);
    ambientOcclusion.updateGtaoMaterial({
        radius: AO_RADIUS,
        samples: AO_SAMPLES,
    });
    ambientOcclusion.blendIntensity = AO_STRENGTH;
    useSceneDepth(ambientOcclusion, scenePicture.depthTexture);
    const bloom = new UnrealBloomPass(
        new THREE.Vector2(1, 1),
        BLOOM_STRENGTH,
        BLOOM_RADIUS,
        BLOOM_THRESHOLD,
    );
    const output = new OutputPass();
    output.renderToScreen = true;
    warmGrade(output);

    // Only the decorations' (PBR) materials reflect it: as the scene's
    // environment, every wall and table would mirror it too.
    const reflections = warmReflections(renderer);
    level.scene.traverse((object) => {
        if (
            object instanceof THREE.Mesh &&
            object.material instanceof THREE.MeshStandardMaterial
        ) {
            object.material.envMap = reflections.texture;
            object.material.envMapIntensity = REFLECTIONS;
        }
    });

    // You, as Santa: added after the reflections, as his coat is velvet.
    // Mirrors see his head too, which the camera sits in.
    const santa = buildSanta();
    const santaShadow = blobShadow(SANTA_SHADOW_RADIUS, SANTA_SHADOW_FADES_AT);
    level.scene.add(santa.object, santaShadow.object);
    markAsYou(santa.object);
    markAsYou(santaShadow.object);

    // The dart in your hand, low and to the right of what you look at.
    if (level.darts) {
        camera.add(level.darts.held);
        markAsYou(level.darts.held);
        level.scene.add(camera);
    }

    // three sizes a point (a bulb's glow or shine, a snowflake, a street
    // lamp's halo) by how tall the picture on screen is; a mirror draws into
    // a smaller picture of its own (see `MIRROR_RESOLUTION`), where they'd
    // come out that much too big. While it draws, they're shrunk to match.
    const pointSizes = new Map<THREE.PointsMaterial, number>();
    level.scene.traverse((object) => {
        if (
            object instanceof THREE.Points &&
            object.material instanceof THREE.PointsMaterial
        ) {
            pointSizes.set(object.material, object.material.size);
        }
    });
    /** The share of their own size the points are drawn at now. */
    let pointsShare = 1;
    const sizePoints = (share: number): void => {
        pointsShare = share;
        pointSizes.forEach((size, material) => {
            material.size = size * share;
        });
    };

    for (const mirror of level.mirrors) {
        mirror.getReflectionCamera(camera).layers.enable(MIRROR_ONLY);
        const reflect = mirror.onBeforeRender.bind(mirror);
        mirror.onBeforeRender = (...drawing) => {
            // As they were afterwards, also for a mirror seen in another.
            const outside = pointsShare;
            sizePoints(MIRROR_RESOLUTION);

            try {
                reflect(...drawing);
            } finally {
                sizePoints(outside);
            }
        };
    }

    /** Seconds to go before the frame rate counts again (see `keepUp`). */
    let settling = SETTLE_SECONDS;
    /**
     * Draw the next frame without waiting its turn: paused, the frames come
     * slowly (see `PAUSED_FPS`), and a new size or the pause itself should
     * show at once.
     */
    let isRedrawDue = true;

    // On every change of size (going full screen, too): the same number of
    // pixels, at most, in a bigger frame is a lower pixel ratio.
    const resize = (settleFor = SETTLE_SECONDS): void => {
        settling = settleFor;
        // A canvas made another size is blank until it's drawn again.
        isRedrawDue = true;
        const width = Math.max(container.clientWidth, 1);
        const height = Math.max(container.clientHeight, 1);
        renderer.setPixelRatio(pixelRatioFor(width, height));
        renderer.setSize(width, height, false);
        const pixels = renderer.getDrawingBufferSize(new THREE.Vector2());
        scenePicture.setSize(pixels.x, pixels.y);
        shadedPicture.setSize(pixels.x, pixels.y);
        ambientOcclusion.setSize(
            Math.ceil(pixels.x * AO_RESOLUTION),
            Math.ceil(pixels.y * AO_RESOLUTION),
        );
        bloom.setSize(
            Math.ceil(pixels.x * BLOOM_RESOLUTION),
            Math.ceil(pixels.y * BLOOM_RESOLUTION),
        );

        for (const mirror of level.mirrors) {
            mirror
                .getRenderTarget()
                .setSize(
                    Math.ceil(pixels.x * MIRROR_RESOLUTION),
                    Math.ceil(pixels.y * MIRROR_RESOLUTION),
                );
        }
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    };
    resize();

    const containerPosition = container.style.position;
    container.style.position = 'relative';

    // A throw's power, under the crosshair while you charge it: the green
    // is the sweet spot, where it flies where you aim.
    const powerMeter = document.createElement('div');
    Object.assign(powerMeter.style, {
        position: 'absolute',
        left: '50%',
        top: 'calc(50% + 46px)',
        width: '140px',
        height: '14px',
        transform: 'translateX(-50%)',
        border: '2px solid var(--color-xmas-ink)',
        background: 'rgba(5, 18, 12, 0.8)',
        pointerEvents: 'none',
        display: 'none',
        zIndex: '10',
    });
    const sweetSpot = document.createElement('div');
    Object.assign(sweetSpot.style, {
        position: 'absolute',
        top: '0',
        bottom: '0',
        left: `${(SWEET_SPOT - SWEET_SPOT_REACH) * 100}%`,
        width: `${SWEET_SPOT_REACH * 200}%`,
        background: 'var(--color-xmas-holly)',
    });
    const power = document.createElement('div');
    Object.assign(power.style, {
        position: 'absolute',
        top: '3px',
        bottom: '3px',
        left: '0',
        width: '0%',
        background: 'var(--color-xmas-gold)',
    });
    powerMeter.append(sweetSpot, power);
    container.appendChild(powerMeter);

    const velocity = new THREE.Vector2();
    const mirrorAt = new THREE.Vector3();
    const timer = new THREE.Timer();
    // Used again every frame rather than made anew: where you'd walk, how
    // far this frame takes you, where you stood before it, which way you
    // look and which way is up (for your ears), the aim's sway, and where
    // Santa's middle is and is pushed out to.
    const wanted = new THREE.Vector2();
    const step = new THREE.Vector2();
    const stoodAt = new THREE.Vector2();
    const lookingAlong = new THREE.Vector3();
    const headUp = new THREE.Vector3();
    const swayTurn = new THREE.Euler(0, 0, 0, 'YXZ');
    const santaMiddle = new THREE.Vector2();
    const santaPushed = new THREE.Vector2();
    /**
     * Everything you can't walk through this frame (see `gatherSolid`): the
     * walls and furniture first, which stand still, so they're kept.
     */
    const solidThisFrame: Collider[] = [...level.colliders];
    /** What of it is in your way (see `besideYou`). */
    const inYourWay: Collider[] = [];
    /** Where what moved since its shadow was drawn is (m): a door, say. */
    const movedSinceShadow: THREE.Vector3[] = [];

    /** Seconds of play spent hunting hats, and how many you have. */
    let huntSeconds = 0;
    let hatsFoundSoFar = 0;
    /** Standing on something, not in the air; and how far to the next step. */
    let isOnGround = true;
    let toNextStep = WALK_STRIDE / 2;
    /** How high (m) what you stand on is: 0 on the floor. */
    let groundHeight = 0;
    let wasPassageOpening = false;
    let toNextGlitter = 0;
    let framesSinceCheck = 0;
    let secondsSinceCheck = 0;
    /** Checks running the frames came easily. */
    let roomyChecks = 0;
    /** The sharpness that was too slow last, and how long (s) ago that was. */
    let tooSlowAt = Infinity;
    let sinceTooSlow = 0;
    /**
     * The last step down, from how sharp and at what frame rate, to see at
     * the next check whether it helped; and how sharp it stays at least,
     * since a step down from there didn't.
     */
    let lastStepDown: { from: number; cost: number } | null = null;
    let noSofterThan = 0;
    /** The GPU's time (ms) on the frames timed since the last check. */
    let gpuMsSinceCheck = 0;
    let framesTimedSinceCheck = 0;
    /** The fastest the frames have come in a check: the screen's rate, or less. */
    let fastestFps = 0;

    /** Starts counting afresh towards the next check. */
    const restartCheck = (): void => {
        framesSinceCheck = 0;
        secondsSinceCheck = 0;
        gpuMsSinceCheck = 0;
        framesTimedSinceCheck = 0;
    };

    /**
     * Steps the sharpness down while the frames come too slowly, and back up
     * while they come easily. A step down that doesn't make it faster is
     * taken back: what holds it up then isn't the pixels (a busy machine, a
     * slow screen), and a blurrier picture wouldn't help. A frame that's
     * slow on purpose (paused, see `PAUSED_FPS`) isn't `isCounted`.
     */
    const keepUp = (seconds: number, isCounted: boolean): void => {
        settling -= seconds;

        // A hiccup (a background tab, a hitch) says nothing of the machine,
        // nor do the frames while it settles, or paused.
        const timed = gpu?.collect() ?? [];

        if (!isCounted || seconds > 0.25 || settling > 0) {
            restartCheck();

            return;
        }

        framesSinceCheck++;
        secondsSinceCheck += seconds;
        sinceTooSlow += seconds;
        gpuMsSinceCheck += timed.reduce((sum, ms) => sum + ms, 0);
        framesTimedSinceCheck += timed.length;

        if (secondsSinceCheck < SHARPNESS_CHECK) {
            return;
        }

        const fps = framesSinceCheck / secondsSinceCheck;
        // What a frame costs (ms; lower is better).
        const cost = 1000 / fps;
        const timedMs =
            framesTimedSinceCheck >= FEWEST_TIMED_FRAMES
                ? gpuMsSinceCheck / framesTimedSinceCheck
                : null;
        // The GPU can't be busy longer than the frames take: a timer that
        // says so counts more than this drawing (on a Mac it does), and
        // only the frame rate decides.
        const gpuMs = timedMs !== null && timedMs <= cost ? timedMs : null;
        restartCheck();
        fastestFps = Math.max(fastestFps, fps);
        const aimedFps = THREE.MathUtils.clamp(
            fastestFps,
            AIMED_FPS_LEAST,
            MAX_FPS,
        );

        const width = Math.max(container.clientWidth, 1);
        const height = Math.max(container.clientHeight, 1);
        const sharper = inHundredths(Math.min(sharpness + SHARPNESS_STEP, 1));
        // Whether a frame costs too much, and whether the sharper picture
        // would fit: by the frame rate, checked against the GPU's own time
        // where it has one. That time grows with the pixels.
        const isTooSlow =
            fps < aimedFps * TOO_SLOW_SHARE &&
            (gpuMs === null || gpuMs > cost * GPU_BOUND_SHARE);
        const isRoomy =
            fps >= aimedFps * ROOMY_SHARE &&
            (gpuMs === null ||
                gpuMs *
                    (pixelRatioFor(width, height, sharper) /
                        renderer.getPixelRatio()) **
                        2 <
                    GPU_ROOMY_MS);

        if (lastStepDown) {
            const { from, cost: before } = lastStepDown;
            lastStepDown = null;

            if (cost > before / STEP_DOWN_HELPS) {
                noSofterThan = from;
                sharpness = from;
                resize(SHARPNESS_SETTLE);

                return;
            }
        }

        if (isTooSlow) {
            roomyChecks = 0;
            // No softer than the softest pixel ratio, so stepping back up
            // again starts right away.
            const softest = Math.max(
                Math.min(MIN_PIXEL_RATIO / sharpestFor(width, height), 1),
                noSofterThan,
            );
            const asSlow = sharpness * Math.sqrt(fps / aimedFps);
            const softer = inHundredths(
                Math.max(
                    THREE.MathUtils.clamp(
                        asSlow,
                        sharpness - BIGGEST_STEP_DOWN,
                        sharpness - SHARPNESS_STEP,
                    ),
                    softest,
                ),
            );

            if (softer < sharpness) {
                lastStepDown = { from: sharpness, cost };
                tooSlowAt = sharpness;
                sinceTooSlow = 0;
                sharpness = softer;
                resize(SHARPNESS_SETTLE);
            }

            return;
        }

        roomyChecks = isRoomy ? roomyChecks + 1 : 0;

        if (sinceTooSlow > TOO_SLOW_FORGOTTEN_AFTER) {
            tooSlowAt = Infinity;
            noSofterThan = 0;
        }

        if (roomyChecks >= 2 && sharper > sharpness && sharper < tooSlowAt) {
            roomyChecks = 0;
            sharpness = sharper;
            resize(SHARPNESS_SETTLE);
        }
    };

    // A frame of another size (full screen, or back) is a fresh start: what
    // was too slow, or didn't help, was so for other pixels.
    const startAfresh = (): void => {
        tooSlowAt = Infinity;
        noSofterThan = 0;
        lastStepDown = null;
        resize();
    };
    const resizeObserver = new ResizeObserver(startAfresh);
    resizeObserver.observe(container);
    // Nor does the size change when the window moves to a screen of another
    // pixel density: that's watched for apart.
    let densityQuery: MediaQueryList | null = null;
    const onDensityChange = (): void => {
        watchDensity();
        startAfresh();
    };
    const watchDensity = (): void => {
        densityQuery?.removeEventListener('change', onDensityChange);
        densityQuery = window.matchMedia(
            `(resolution: ${window.devicePixelRatio}dppx)`,
        );
        densityQuery.addEventListener('change', onDensityChange);
    };
    watchDensity();

    // Every shader built now, while it loads, not each the first time its
    // thing comes into view: a hitch every time. Built as the scene's drawn,
    // into a picture, not onto the screen.
    // Not waited for past the graphics being lost: three.js would then wait
    // on the shaders forever, and the office would never be let go of.
    const graphicsLost = new Promise<void>((resolve) =>
        renderer.domElement.addEventListener('webglcontextlost', (event) => {
            if (event.isTrusted) {
                resolve();
            }
        }),
    );
    let hasFailedToLoad = false;
    let loadError: unknown;

    renderer.setRenderTarget(scenePicture);

    try {
        await Promise.race([
            renderer.compileAsync(level.scene, camera),
            graphicsLost,
        ]);
    } catch (error) {
        hasFailedToLoad = true;
        loadError = error;
    }

    renderer.setRenderTarget(null);

    /**
     * When the last frame was due, on the beat of `MAX_FPS`, or paused of
     * `PAUSED_FPS`; and whether it was drawn paused.
     */
    let lastFrameAt = -Infinity;
    let wasPaused = true;
    const pausedFrameMs = 1000 / PAUSED_FPS;
    /**
     * The time (ms) between the screen's refreshes, from the last few, and
     * when the last one came: so the frames can come on every so many of
     * them (see `MAX_FPS`).
     */
    const refreshGaps: number[] = [];
    const sortedGaps: number[] = [];
    let lastRefreshAt = -Infinity;
    let refreshMs = 1000 / 60;
    let playingFrameMs = refreshMs;
    const timeRefresh = (time: number): void => {
        const gap = time - lastRefreshAt;
        lastRefreshAt = time;

        // A hitch or a background tab isn't the screen's rate.
        if (!(gap > 0 && gap < 50)) {
            return;
        }

        refreshGaps.push(gap);

        if (refreshGaps.length > REFRESH_SAMPLES) {
            refreshGaps.shift();
        }

        sortedGaps.length = 0;
        sortedGaps.push(...refreshGaps);
        sortedGaps.sort((a, b) => a - b);
        refreshMs = sortedGaps[sortedGaps.length >> 1];
        playingFrameMs =
            refreshMs * Math.max(1, Math.round(1000 / MAX_FPS / refreshMs));
    };
    /** Whether the last frame drew the shadows again too: a slow one, on purpose. */
    let drewShadowsLast = false;
    /** Told each frame once it's drawn: see `onFrameDrawn`. */
    let frameDrawn: ((view: HTMLCanvasElement) => void) | null = null;
    /** Whether the throwing line was in reach, as last told. */
    let wasLineInReach = false;

    renderer.setAnimationLoop((time) => {
        // A refresh that isn't at a time at all wasn't the browser's.
        if (!Number.isFinite(time)) {
            return;
        }

        timeRefresh(time);
        // Captured again, it's back at full speed from this very refresh.
        const isPaused = !isLocked;
        const frameMs = isPaused ? pausedFrameMs : playingFrameMs;

        // The browser's clock never runs back. If it seems to, the beat
        // starts anew from here, rather than drawing nothing until the time
        // has caught up with where it was.
        if (time < lastFrameAt - frameMs) {
            isRedrawDue = true;
        }

        const sinceLastFrame = time - lastFrameAt;

        // Never as much as half a refresh early: that would be the refresh
        // before the one it's due on.
        const earlySlack = Math.min(FRAME_EARLY_SLACK, refreshMs / 2);

        if (!isRedrawDue && sinceLastFrame < frameMs - earlySlack) {
            return;
        }

        // Playing, every so many refreshes: from this one. Paused, kept on
        // the beat, not on this refresh, so it still gets `PAUSED_FPS` a
        // second; after a pause (a background tab), or a frame drawn at
        // once, it starts the beat anew.
        lastFrameAt =
            isPaused && !isRedrawDue && sinceLastFrame < frameMs * 2
                ? lastFrameAt + frameMs
                : time;
        isRedrawDue = false;

        timer.update(time);
        // Never less than nothing, whatever the time said: a clock wound
        // back adds nothing, and takes nothing off.
        const delta = Math.max(timer.getDelta(), 0) || 0;
        // Paused, the frames come slowly on purpose, and the first one back
        // comes after a paused wait: neither tells how fast this machine
        // draws, nor is that wait time spent hunting.
        const isPlayedThrough = !isPaused && !wasPaused;
        wasPaused = isPaused;
        // Nor does a frame that drew the shadows again (a door swinging):
        // it's the one this delta timed.
        keepUp(delta, isPlayedThrough && delta > 0 && !drewShadowsLast);
        const seconds = Math.min(delta, LONGEST_STEP);
        // You only move on frames played through, and every one of them
        // counts on the clock, as far as it moves the world on: the clock
        // is the time you had to get where you are, however fast or slowly
        // the frames come. Behind the pause screen you stand still.
        const playedSeconds = isPlayedThrough ? seconds : 0;

        if (hatsFoundSoFar < ELF_HATS) {
            huntSeconds += playedSeconds;
        }

        // Where the game has you, whatever moved the camera since.
        eyesOf(camera.position);

        // Walked off with it: out of reach, you let go.
        if (
            heldShut &&
            Math.hypot(player.x - heldShut.x, player.y - heldShut.z) >
                heldShut.width + PICK_UP_REACH
        ) {
            heldShut = null;
        }

        // Doors, the secret passage and the darts move on played time only:
        // behind the pause screen the clock stands still, and so do they, or
        // pausing would open the passage for free.
        swingDoors(
            level.doors,
            player,
            velocity,
            playedSeconds,
            sounds,
            heldShut,
        );
        const secret = level.secretPassage?.update(player, playedSeconds);
        // Once the doors have swung: what's solid stays so all frame.
        gatherSolid();

        if (
            level.secretPassage &&
            (secret === 'phonePlaced' ||
                secret === 'phoneNear' ||
                secret === 'phoneNearUnderneath')
        ) {
            sounds.play(
                secret === 'phonePlaced' ? 'phoneRing' : 'phoneNear',
                heardFrom(level.secretPassage.phoneAt()),
            );
        }

        listen(seconds);

        if (secret) {
            events.onSecretPassage(secret);
        }

        const nearHat = level.elfHats.update(player, seconds);

        if (nearHat) {
            events.onElfHatNear(nearHat === 'nearHatUnderneath');
        }

        // Turned by the sway only while it's drawn, and thrown: the mouse
        // turns how you look without it.
        swayAim(seconds);
        camera.quaternion.multiply(sway);

        if (level.darts) {
            const darts = level.darts.update(
                playedSeconds,
                level.scene,
                camera,
                [santa.object],
                player,
            );

            if (darts.isLetGo) {
                sounds.play('dartThrow');
            }

            powerMeter.style.display = darts.charge === null ? 'none' : 'block';

            if (darts.charge !== null) {
                power.style.width = `${darts.charge * 100}%`;
            }

            charged = darts.charge ?? 0;

            for (const { at, hit } of darts.landings) {
                sounds.play(DART_SOUNDS[hit], heardFrom(at));
            }

            for (const thrown of darts.throws) {
                events.onDarts({ kind: 'thrown', ...thrown });
            }

            if (darts.isNearBoard) {
                events.onDarts({ kind: 'nearBoard' });
            }

            if (darts.aim !== aimedAtOnBoard) {
                aimedAtOnBoard = darts.aim;
                events.onDarts({ kind: 'aim', label: darts.aim });
            }
        }

        walkToTheLine(playedSeconds);

        const isLineInReach =
            level.darts !== null &&
            (isAtTheLine ||
                player.distanceTo(level.darts.line) <= LINE_REACH);

        if (isLineInReach !== wasLineInReach) {
            wasLineInReach = isLineInReach;
            events.onLineInReach?.(isLineInReach);
        }
        walk(playedSeconds);
        level.update(seconds);

        santa.follow(
            camera,
            howFarSantaGivesWay(),
            velocity.length(),
            seconds,
            1 - crouch * (1 - CROUCH_EYE_HEIGHT / EYE_HEIGHT),
        );
        // Under his middle, behind your eyes: as `howFarSantaGivesWay` just
        // found it.
        santaShadow.fall(
            santaMiddle.x,
            groundHeight,
            santaMiddle.y,
            eyeHeight - EYE_HEIGHT - groundHeight,
        );

        for (const mirror of level.mirrors) {
            mirror.visible =
                mirror.getWorldPosition(mirrorAt).distanceTo(camera.position) <
                MIRROR_REACH;
        }

        movedSinceShadow.length = 0;

        for (const door of level.doors) {
            if (hasTurnedSinceShadow(door)) {
                movedSinceShadow.push(doorAt(door));
            }
        }

        for (const point of level.secretPassage?.movingAt() ?? []) {
            movedSinceShadow.push(point);
        }

        redrawShadowsNear(movedSinceShadow);

        // Timed on the GPU, all of the drawing; not counted when shadows are
        // drawn again too (a door swinging), which isn't the usual frame.
        const isUsualFrame = !renderer.shadowMap.needsUpdate;
        gpu?.begin();
        renderer.setRenderTarget(scenePicture);
        renderer.render(level.scene, camera);
        ambientOcclusion.render(
            renderer,
            shadedPicture,
            scenePicture,
            seconds,
            false,
        );
        // Added onto the picture it reads: the other goes unused.
        bloom.render(renderer, shadedPicture, shadedPicture, seconds, false);
        // On screen: the picture it would write to goes unused.
        output.render(renderer, shadedPicture, shadedPicture, seconds, false);
        gpu?.end(isUsualFrame);
        drewShadowsLast = !isUsualFrame;
        frameDrawn?.(renderer.domElement);
        camera.quaternion.multiply(sway.invert());
        sway.invert();
    });

    /**
     * The aim's sway this frame, into `sway`: two slow swings each way, out
     * of step, so it never quite repeats; at the throwing line, holding
     * darts, and not there on the way to it.
     */
    function swayAim(seconds: number): void {
        const isSwaying =
            isAtTheLine && !toTheLine && (level.darts?.holding() ?? 0) > 0;
        swaying = THREE.MathUtils.clamp(
            swaying + (isSwaying ? seconds : -seconds) / AIM_SWAY_FADES,
            0,
            1,
        );

        if (swaying === 0) {
            sway.identity();

            return;
        }

        swaySeconds += seconds;
        const t = swaySeconds * Math.PI * 2;
        const reach = AIM_SWAY * swaying * (1 + AIM_SWAY_CHARGED * charged);
        sway.setFromEuler(
            swayTurn.set(
                (reach *
                    (Math.sin(t * 0.35 + 2.1) +
                        0.6 * Math.sin(t * 0.83 + 0.4))) /
                    1.6,
                (reach *
                    (Math.sin(t * 0.27) + 0.6 * Math.sin(t * 0.61 + 1.3))) /
                    1.6,
                0,
                'YXZ',
            ),
        );
    }

    function walk(seconds: number): void {
        // At the throwing line you stay put: you only look round, and throw.
        const canWalk = !isAtTheLine;
        const forward = canWalk
            ? Number(keys.has('KeyW') || keys.has('ArrowUp')) -
              Number(keys.has('KeyS') || keys.has('ArrowDown')) +
              stick.y
            : 0;
        const sideways = canWalk
            ? Number(keys.has('KeyD') || keys.has('ArrowRight')) -
              Number(keys.has('KeyA') || keys.has('ArrowLeft')) +
              stick.x
            : 0;
        const isRunning =
            !isCrouching &&
            (keys.has('ShiftLeft') ||
                keys.has('ShiftRight') ||
                stick.length() >= STICK_RUNS);
        const speed = isCrouching
            ? CROUCH_SPEED
            : isRunning
              ? RUN_SPEED
              : WALK_SPEED;
        crouch +=
            (Number(isCrouching) - crouch) *
            Math.min(seconds / CROUCH_SECONDS, 1);

        // Where the camera looks, flat on the floor.
        const yaw = camera.rotation.y;
        wanted.set(
            -Math.sin(yaw) * forward + Math.cos(yaw) * sideways,
            -Math.cos(yaw) * forward - Math.sin(yaw) * sideways,
        );

        // A key goes all the way; the stick as far as it's pushed.
        if (wanted.lengthSq() > 0) {
            wanted.setLength(speed * Math.min(wanted.length(), 1));
        }

        velocity.lerp(wanted, Math.min(seconds / SPEED_SMOOTHING, 1));

        // Small steps, so a fast step can't skip past a thin wall.
        step.copy(velocity).multiplyScalar(seconds);
        const steps = Math.max(1, Math.ceil(step.length() / (BODY_RADIUS / 2)));

        const inTheWay = besideYou();
        stoodAt.copy(player);

        for (let i = 0; i < steps; i++) {
            player.addScaledVector(step, 1 / steps);
            pushOut(player, inTheWay);
        }

        jump(seconds, solidThisFrame);
        eyesOf(camera.position);
        footsteps(player.distanceTo(stoodAt), isRunning);
    }

    /**
     * On your way to the throwing line, or off it: there in a smooth walk,
     * with footsteps, turning to face the board on the way there. Off it, you
     * walk freely again once you're there.
     */
    function walkToTheLine(seconds: number): void {
        if (!toTheLine) {
            return;
        }

        toTheLine.along = Math.min(
            toTheLine.along + seconds / toTheLine.seconds,
            1,
        );
        // Slow to start and to stop, as you'd walk it.
        const share = THREE.MathUtils.smoothstep(toTheLine.along, 0, 1);
        stoodAt.copy(player);
        player.lerpVectors(toTheLine.from, toTheLine.to, share);
        pushOut(player, besideYou());

        if (toTheLine.toLook) {
            // With this frame's sway, as it's taken off again once drawn.
            camera.quaternion
                .slerpQuaternions(toTheLine.fromLook, toTheLine.toLook, share)
                .multiply(sway);
        }

        footsteps(player.distanceTo(stoodAt), false);

        if (toTheLine.along === 1) {
            isAtTheLine = toTheLine.toLook !== null;
            toTheLine = null;
        }
    }

    /**
     * A footstep every stride you walk on something, not in the air:
     * shorter and quieter ones crouched.
     */
    function footsteps(walked: number, isRunning: boolean): void {
        if (!isOnGround || walked === 0) {
            return;
        }

        toNextStep -= walked;

        if (toNextStep <= 0) {
            const volume = isCrouching ? CROUCH_STEP_VOLUME : 1;
            sounds.play(
                groundHeight > ON_FURNITURE
                    ? 'woodStep'
                    : isRunning
                      ? 'runStep'
                      : 'step',
                { volume },
            );
            sounds.play('sleighBells', {
                volume: (isRunning ? BELLS_RUNNING : BELLS_WALKING) * volume,
            });
            toNextStep = isCrouching
                ? CROUCH_STRIDE
                : isRunning
                  ? RUN_STRIDE
                  : WALK_STRIDE;
        }
    }

    /**
     * What you hear wherever you are: from where you stand and the way you
     * look, echoing as the room round you does; the wind, louder at a
     * window; the secret door, when it starts to swing; and a hat nearby,
     * glittering.
     */
    function listen(seconds: number): void {
        sounds.setListener(
            camera.position,
            camera.getWorldDirection(lookingAlong),
            headUp.set(0, 1, 0).applyQuaternion(camera.quaternion),
        );
        sounds.setAcoustics(acousticsOf(level.roomSizeAt(player.x, player.y)));
        const windowNearness = THREE.MathUtils.clamp(
            1 - level.distanceToWindow(player.x, player.y) / WIND_REACH,
            0,
            1,
        );

        // Only when it changes: standing still, or far from every window,
        // the wind keeps sounding as it was last set to.
        if (windowNearness !== windowNearnessHeard) {
            sounds.setWindowNearness(windowNearness);
            windowNearnessHeard = windowNearness;
        }

        const isPassageOpening = level.secretPassage?.isOpening() ?? false;

        if (level.secretPassage && isPassageOpening !== wasPassageOpening) {
            // From the door itself, in the wall: never behind it.
            sounds.play(isPassageOpening ? 'passageOpens' : 'passageShuts', {
                at: level.secretPassage.doorAt,
            });
            wasPassageOpening = isPassageOpening;
        }

        const hat = level.elfHats.nearest(player);
        const toHat = hat
            ? Math.hypot(hat.x - player.x, hat.z - player.y)
            : Infinity;
        toNextGlitter -= seconds;

        if (
            hat &&
            isLocked &&
            toHat < HAT_GLITTER_REACH &&
            toNextGlitter <= 0
        ) {
            sounds.play('hatNear', heardFrom(hat));
            toNextGlitter = HAT_GLITTER_EVERY;
        }
    }

    /**
     * Whether `door` has turned since its shadow was last drawn, noting its
     * angle if so, as it's drawn again now. Every door starts shut, as drawn.
     */
    function hasTurnedSinceShadow(door: Door): boolean {
        const drawnAt = shadowDrawnAt.get(door) ?? 0;

        if (Math.abs(door.angle - drawnAt) < DOOR_SHADOW_STEP) {
            return false;
        }

        shadowDrawnAt.set(door, door.angle);

        return true;
    }

    /**
     * Draws the shadows again of the lights in reach of what's `moving`
     * (m), a door swinging: the others stay as they were.
     */
    function redrawShadowsNear(moving: THREE.Vector3[]): void {
        for (const { shadow, at, reach } of shadowLights) {
            const isInReach = moving.some((point) =>
                at
                    ? reach === 0 ||
                      at.distanceTo(point) < reach + SHADOW_REACH_MARGIN
                    : level.distanceToWindow(point.x, point.z) < MOONLIT_REACH,
            );

            if (isInReach) {
                shadow.needsUpdate = true;
                renderer.shadowMap.needsUpdate = true;
            }
        }
    }

    /** A sound from `at`: duller if there's a wall between you and it. */
    function heardFrom(at: THREE.Vector3): PlayOptions {
        return {
            at,
            isMuffled: level.isWallBetween(player.x, player.y, at.x, at.z),
        };
    }

    /**
     * Gathers everything you can't walk through this frame into
     * `solidThisFrame`: the walls and furniture it keeps, then the leaves of
     * the doors and of the secret passage as they are now, once they've
     * swung.
     */
    function gatherSolid(): void {
        solidThisFrame.length = level.colliders.length;

        for (const door of level.doors) {
            solidThisFrame.push(leafOf(door));
        }

        for (const collider of level.secretPassage?.colliders() ?? []) {
            solidThisFrame.push(collider);
        }
    }

    /**
     * What's solid this frame you'd walk into, not over: up past your feet.
     * Into the same array each time, so done with it before asking again.
     */
    function besideYou(): Collider[] {
        const feet = eyeHeight - EYE_HEIGHT;
        inYourWay.length = 0;

        for (const box of solidThisFrame) {
            if (box.top > feet + STEP_UP) {
                inYourWay.push(box);
            }
        }

        return inYourWay;
    }

    /**
     * Up with Space (held, you hop again as you land), and down onto what's
     * under you: the floor, or a desk, table or chair you jumped onto. Walk
     * off its edge and you drop; the ceiling stops your head.
     */
    function jump(seconds: number, colliders: Collider[]): void {
        const ground = groundUnder(player, eyeHeight - EYE_HEIGHT, colliders);

        if (
            eyeHeight - EYE_HEIGHT <= ground &&
            keys.has('Space') &&
            !isCrouching &&
            !isAtTheLine
        ) {
            upwardSpeed = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
            sounds.play('jump');
            sounds.play('sleighBells', { volume: BELLS_RUNNING });
        }

        // At the step's average speed: as high a jump at any frame rate.
        eyeHeight += (upwardSpeed - (GRAVITY * seconds) / 2) * seconds;
        upwardSpeed -= GRAVITY * seconds;

        isOnGround = eyeHeight - EYE_HEIGHT <= ground;
        groundHeight = ground;

        // Landed, or stepped up onto something a little higher.
        if (eyeHeight - EYE_HEIGHT < ground) {
            if (upwardSpeed < -LANDING_SPEED) {
                sounds.play(ground > ON_FURNITURE ? 'woodLand' : 'land');
                sounds.play('sleighBells', { volume: BELLS_RUNNING });
                toNextStep = WALK_STRIDE / 2;
            }

            eyeHeight = ground + EYE_HEIGHT;
            upwardSpeed = Math.max(upwardSpeed, 0);
        }

        // Where that's tight, standing on something, you stay on it.
        const highest = Math.max(
            level.ceilingOver(player.x, player.y) - HEAD_ABOVE_EYES,
            ground + EYE_HEIGHT,
        );

        if (eyeHeight > highest) {
            if (upwardSpeed > 0 && highest > ground + EYE_HEIGHT) {
                sounds.play('headBump');
            }

            eyeHeight = highest;
            upwardSpeed = Math.min(upwardSpeed, 0);
        }
    }

    /**
     * How far Santa's body, behind your eyes, is in walls, furniture or door
     * leaves (x, z): he gives way that far, not you, so you still fit
     * everywhere you would without him. The same vector every frame.
     */
    function howFarSantaGivesWay(): THREE.Vector2 {
        const yaw = camera.rotation.y;
        // Behind your eyes: the camera looks along (-sin, -cos).
        santaMiddle
            .set(Math.sin(yaw), Math.cos(yaw))
            .multiplyScalar(SANTA_BODY.behindEyes)
            .add(player);
        santaPushed.copy(santaMiddle);
        pushOut(santaPushed, besideYou(), SANTA_BODY.radius);

        // In a gap narrower than he is, he can't get out: he gives what he can.
        return santaPushed.sub(santaMiddle).clampLength(0, SANTA_BODY.radius);
    }

    const game: OfficeGame = {
        elapsedMs: () => Math.round(huntSeconds * 1000),
        lock: () => {
            // A tap on the start or pause screen: it plays from now on, with
            // the controls on screen.
            if (isTouch) {
                if (!isLocked) {
                    sounds.wake();
                    setPlaying(true);
                }

                return;
            }

            // Without a mouse to capture, nor a way to ask for it: told so,
            // and, as it can't be played, kept quiet.
            if (typeof renderer.domElement.requestPointerLock !== 'function') {
                events.onLockRefused(true);

                return;
            }

            // A click on the start or pause screen: it may play from now on.
            sounds.wake();
            isAskingForLock = true;
            // The browser's answer is listened for: a no would otherwise go
            // unseen.
            void Promise.resolve(
                renderer.domElement.requestPointerLock(),
            ).catch(lockRefused);
        },
        release: stopPlaying,
        elfHatsTotal: ELF_HATS,
        onFrameDrawn: (draw) => {
            frameDrawn = draw;
        },
        recordingSound: () => sounds.recordingStream(),
        isMuted: () => sounds.isMuted(),
        setMuted: (isMuted) => sounds.setMuted(isMuted),
        touch,
        dispose: () => {
            sounds.dispose();
            renderer.setAnimationLoop(null);
            gpu?.dispose();
            resizeObserver.disconnect();
            densityQuery?.removeEventListener('change', onDensityChange);
            document.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('keyup', onKeyUp);
            document.removeEventListener('mousedown', onMouseDown);
            document.removeEventListener('mouseup', onMouseUp);
            document.removeEventListener('contextmenu', onContextMenu);
            document.removeEventListener(
                'pointerlockerror',
                onPointerLockError,
            );
            document.removeEventListener(
                'pointerlockchange',
                onPointerLockChange,
            );
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener(
                'visibilitychange',
                onVisibilityChange,
            );
            renderer.domElement.removeEventListener(
                'webglcontextlost',
                onContextLost,
            );

            // Only if captured: without the Pointer Lock API there's nothing
            // to let go of, and asking would throw, leaving the rest undone.
            // On a touch screen it was never captured.
            if (isLocked && !isTouch) {
                document.exitPointerLock();
            }

            releaseSharedTextures(renderer, level.scene);
            level.dispose();
            ambientOcclusion.dispose();
            bloom.dispose();
            output.dispose();
            reflections.dispose();
            scenePicture.depthTexture?.dispose();
            scenePicture.dispose();
            shadedPicture.dispose();
            renderer.dispose();
            // Lets the browser have the WebGL context back now, rather than
            // whenever the canvas is collected: a few rounds of PLAY and
            // STOPPEN would otherwise run into its limit on contexts.
            renderer.forceContextLoss();
            renderer.domElement.remove();
            powerMeter.remove();
            container.style.position = containerPosition;
        },
    };

    // Lost on the way, or left: let go of again at once, all of it.
    if (
        hasFailedToLoad ||
        renderer.getContext().isContextLost() ||
        signal?.aborted
    ) {
        game.dispose();
        signal?.throwIfAborted();

        throw hasFailedToLoad
            ? loadError
            : new Error('The graphics were lost while the office loaded.');
    }

    // Frozen: nothing on the page can swap what it does for something else,
    // such as the time it tells.
    return Object.freeze(game);
}

/**
 * Lets go of the textures three.js keeps for good and shares between every
 * renderer: the lookup table for its lighting (`dfgLUT`). Each renderer that
 * used it hangs on to it, and it on to the renderer, its WebGL context and
 * everything it drew, run after run, unless it's disposed. Any next renderer
 * sends it to the graphics card again.
 */
function releaseSharedTextures(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
): void {
    const shared = new Set<THREE.Texture>();

    scene.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) {
            return;
        }

        const materials: THREE.Material[] = Array.isArray(child.material)
            ? child.material
            : [child.material];

        for (const material of materials) {
            const { uniforms } = renderer.properties.get(material) as {
                uniforms?: Record<string, THREE.IUniform | undefined>;
            };
            const table: unknown = uniforms?.dfgLUT?.value;

            if (table instanceof THREE.Texture) {
                shared.add(table);
            }
        }
    });

    shared.forEach((texture) => texture.dispose());
}

/**
 * Lets the ambient occlusion read the depth the scene was just drawn with,
 * instead of drawing the whole office a second time for it; it works out the
 * surfaces' directions from that depth. Glass, curtains, the sky's pictures,
 * snow and lights write no depth, so they cast no occlusion either.
 */
function useSceneDepth(pass: GTAOPass, depth: THREE.DepthTexture | null): void {
    if (!depth) {
        return;
    }

    pass.setGBuffer(depth);
    pass.gtaoMaterial.needsUpdate = true;
    pass.pdMaterial.needsUpdate = true;
}

/** Pushes a body at (x, z), this wide round, out of everything it stands in. */
function pushOut(
    player: THREE.Vector2,
    colliders: Collider[],
    radius = BODY_RADIUS,
): void {
    for (let pass = 0; pass < 3; pass++) {
        for (const box of colliders) {
            const dx = player.x - box.x;
            const dz = player.y - box.z;
            // To its furthest corner: turned, a box reaches further along x
            // or z than its longer half. Its two halves together are a bit
            // more than that, and cheaper: this runs for every box, three
            // times over, a few times a frame.
            const reach = box.halfWidth + box.halfDepth + radius;

            if (Math.abs(dx) > reach || Math.abs(dz) > reach) {
                continue;
            }

            // Into the box's own frame: u along its width, v along its depth.
            const u = dx * box.cos + dz * box.sin;
            const v = -dx * box.sin + dz * box.cos;
            const nearestU = THREE.MathUtils.clamp(
                u,
                -box.halfWidth,
                box.halfWidth,
            );
            const nearestV = THREE.MathUtils.clamp(
                v,
                -box.halfDepth,
                box.halfDepth,
            );
            let awayU = u - nearestU;
            let awayV = v - nearestV;
            const distance = Math.sqrt(awayU * awayU + awayV * awayV);

            if (distance >= radius) {
                continue;
            }

            if (distance > 1e-6) {
                const push = (radius - distance) / distance;
                awayU *= push;
                awayV *= push;
            } else if (
                box.halfWidth - Math.abs(u) <
                box.halfDepth - Math.abs(v)
            ) {
                // Inside it: out by the nearest side.
                awayU =
                    Math.sign(u || 1) * (box.halfWidth - Math.abs(u) + radius);
                awayV = 0;
            } else {
                awayU = 0;
                awayV =
                    Math.sign(v || 1) * (box.halfDepth - Math.abs(v) + radius);
            }

            player.x += awayU * box.cos - awayV * box.sin;
            player.y += awayU * box.sin + awayV * box.cos;
        }
    }
}

/**
 * Swings the floppy doors. Walk into one and it swings away from you about as
 * fast as you walk; it keeps swinging once you stop pushing and bounces off
 * its stop (and off you). Walk away and a weak closer pulls it shut with a
 * little wobble before it latches. It creaks as it starts to swing, bumps
 * against its stop and clicks as it latches. The door you hold (`heldShut`,
 * the button down on it) you pull shut at once, and it stays shut, latched,
 * however you walk into it, until you let go.
 */
function swingDoors(
    doors: Door[],
    player: THREE.Vector2,
    velocity: THREE.Vector2,
    seconds: number,
    sounds: GameSounds,
    heldShut: Door | null,
): void {
    for (const door of doors) {
        const isHeld = door === heldShut;
        const leaf = leafOf(door);
        // The leaf from its hinge to its far end.
        const leafX = leaf.cos * door.width;
        const leafZ = leaf.sin * door.width;
        const hingeX = leaf.x - leafX / 2;
        const hingeZ = leaf.z - leafZ / 2;

        // The point of the leaf nearest you, and the way to it.
        const along = THREE.MathUtils.clamp(
            ((player.x - hingeX) * leafX + (player.y - hingeZ) * leafZ) /
                (door.width * door.width),
            0,
            1,
        );
        const toLeafX = hingeX + leafX * along - player.x;
        const toLeafZ = hingeZ + leafZ * along - player.y;
        const distance = Math.hypot(toLeafX, toLeafZ) || 1;

        // The way the leaf's end moves as its angle grows (a turn about the
        // up axis takes (x, z) towards (z, -x)), and which sign is away.
        const awayFromYou = Math.sign(leafZ * toLeafX - leafX * toLeafZ) || 1;
        const lever = Math.max(door.width * along, 0.2);

        if (!isHeld && distance < BODY_RADIUS + DOOR_CONTACT) {
            const into =
                (velocity.x * toLeafX + velocity.y * toLeafZ) / distance;

            if (into > 0) {
                // Pushing into it: it swings away at (at least) your speed.
                const wanted = (awayFromYou * into * DOOR_PUSH) / lever;

                if (
                    Math.abs(door.speed) < Math.abs(wanted) ||
                    Math.sign(door.speed) !== Math.sign(wanted)
                ) {
                    door.speed = wanted;
                }

                if (door.isLatched) {
                    sounds.play('doorCreak', {
                        at: doorAt(door),
                        volume: doorLoudness(wanted, 0.4),
                    });
                }

                door.isLatched = false;
            } else if (
                Math.sign(door.speed) === -awayFromYou &&
                distance < BODY_RADIUS + 0.02
            ) {
                // Swinging into you: it bounces off.
                door.speed = -door.speed * DOOR_BOUNCE;
            }
        }

        door.leftAlone =
            Math.hypot(player.x - door.x, player.y - door.z) <
            door.width + DOOR_REACH
                ? 0
                : door.leftAlone + seconds;

        if (door.isLatched) {
            continue;
        }

        if (isHeld) {
            if (Math.abs(door.angle) < DOOR_LATCH) {
                door.angle = 0;
                door.speed = 0;
                door.isLatched = true;
                door.swing.rotation.y = 0;
                sounds.play('doorLatch', { at: doorAt(door) });
                continue;
            }

            // Moved by hand, straight shut and not past it: it keeps no
            // swing of its own, so letting go leaves it where it is. Not
            // through you, if you're in its way (you stand off its leaf by
            // its half thickness): it stops against you.
            const shutting = -Math.sign(door.angle);
            const isAgainstYou =
                distance < BODY_RADIUS + LEAF_THICKNESS / 2 + DOOR_CONTACT &&
                shutting === -awayFromYou;
            door.speed = 0;

            if (!isAgainstYou) {
                door.angle +=
                    shutting *
                    Math.min(DOOR_PULL_SPEED * seconds, Math.abs(door.angle));
            }

            door.swing.rotation.y = door.angle;
            continue;
        }

        if (door.leftAlone > DOOR_CLOSES_AFTER) {
            door.speed -= door.angle * DOOR_CLOSER * seconds;
        }

        door.speed *= Math.exp(-DOOR_DAMPING * seconds);
        door.angle += door.speed * seconds;

        // The stop.
        if (Math.abs(door.angle) > DOOR_STOP) {
            if (Math.abs(door.speed) > DOOR_BUMP_SPEED) {
                sounds.play('doorBump', {
                    at: doorAt(door),
                    volume: doorLoudness(door.speed, 0.3),
                });
            }

            door.angle = Math.sign(door.angle) * DOOR_STOP;
            door.speed = -door.speed * DOOR_BOUNCE;
        }

        if (
            door.leftAlone > DOOR_CLOSES_AFTER &&
            Math.abs(door.angle) < DOOR_LATCH &&
            Math.abs(door.speed) < 0.3
        ) {
            door.angle = 0;
            door.speed = 0;
            door.isLatched = true;
            sounds.play('doorLatch', { at: doorAt(door) });
        }

        door.swing.rotation.y = door.angle;
    }
}

/**
 * Where (m) a door is, at its handle's height: where its sounds come from,
 * and what's in reach of a light, so its shadow is drawn as it swings.
 */
function doorAt(door: Door): THREE.Vector3 {
    return new THREE.Vector3(door.x, DOOR_SOUND_HEIGHT, door.z);
}

/** How loud a door swinging at `speed` (rad/s) is: at least `quietest`. */
function doorLoudness(speed: number, quietest: number): number {
    return THREE.MathUtils.clamp(
        Math.abs(speed) / DOOR_LOUDEST_SPEED,
        quietest,
        1,
    );
}

/**
 * Whether `event` is one of the page's own keys (see `PAGE_KEYS`), pressed
 * by itself or with Shift (Shift+Tab goes back), not as a shortcut.
 */
function isPageKey(event: KeyboardEvent): boolean {
    return (
        PAGE_KEYS.includes(event.code) &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
    );
}

/** `value` to two decimals: sums of tenths don't drift off them. */
function inHundredths(value: number): number {
    return Math.round(value * 100) / 100;
}

/**
 * A light that casts shadows: its shadow, where it is (null for the moon,
 * which shines from everywhere) and how far (m) it reaches, 0 for no end.
 */
type ShadowLight = {
    shadow: THREE.LightShadow;
    at: THREE.Vector3 | null;
    reach: number;
};

/**
 * Every light in the `scene` that casts shadows, each set to have its
 * shadow drawn now and then only when asked.
 */
function lightsWithShadows(scene: THREE.Scene): ShadowLight[] {
    const lights: ShadowLight[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((object) => {
        if (
            !(
                object instanceof THREE.SpotLight ||
                object instanceof THREE.PointLight ||
                object instanceof THREE.DirectionalLight
            ) ||
            !object.castShadow
        ) {
            return;
        }

        object.shadow.autoUpdate = false;
        object.shadow.needsUpdate = true;
        lights.push(
            object instanceof THREE.DirectionalLight
                ? { shadow: object.shadow, at: null, reach: 0 }
                : {
                      shadow: object.shadow,
                      at: object.getWorldPosition(new THREE.Vector3()),
                      reach: object.distance,
                  },
        );
    });

    return lights;
}

/** How a space this big (m, see `roomSizeAt`) echoes. */
function acousticsOf(roomSize: number): Acoustics {
    if (roomSize < BOOTH_SIZE) {
        return 'booth';
    }

    return roomSize < ROOM_SIZE ? 'room' : 'office';
}

/**
 * A door's leaf where it stands now, as a collider: from the hinge, across
 * the doorway, turned by how far it has swung.
 */
function leafOf(door: Door): Collider {
    // Along the door, from the hinge towards its other side.
    const alongX = -door.hingeSide * door.cos;
    const alongZ = -door.hingeSide * door.sin;
    const hingeX = door.x - (alongX * door.width) / 2;
    const hingeZ = door.z - (alongZ * door.width) / 2;
    // Turned like the leaf: by the swing's angle about the up axis.
    const angle = door.swing.rotation.y;
    const leafX = alongX * Math.cos(angle) + alongZ * Math.sin(angle);
    const leafZ = -alongX * Math.sin(angle) + alongZ * Math.cos(angle);

    return {
        x: hingeX + (leafX * door.width) / 2,
        z: hingeZ + (leafZ * door.width) / 2,
        halfWidth: door.width / 2,
        halfDepth: LEAF_THICKNESS / 2,
        cos: leafX,
        sin: leafZ,
        top: Infinity,
    };
}

/**
 * How high (m) what you stand on at `player` is: the highest top, no more
 * than a step above your `feet`, of what's under your middle, or the floor.
 * Off its edge you drop, unless there's no room for you down there (between
 * a chair and the wall under a window): then you stay up on what you're
 * still partly over, instead of landing wedged in between.
 */
function groundUnder(
    player: THREE.Vector2,
    feet: number,
    colliders: Collider[],
): number {
    const reachable = colliders.filter((box) => box.top <= feet + STEP_UP);
    const ground = highestWithin(player, reachable, FOOTING);
    const partlyOver = highestWithin(player, reachable, BODY_RADIUS);

    if (partlyOver > ground && !fitsAt(player, ground, colliders)) {
        return partlyOver;
    }

    return ground;
}

/** The highest top of `colliders` within `reach` of `player`, or the floor. */
function highestWithin(
    player: THREE.Vector2,
    colliders: Collider[],
    reach: number,
): number {
    let highest = 0;

    for (const box of colliders) {
        if (box.top > highest && distanceOutside(player, box) <= reach) {
            highest = box.top;
        }
    }

    return highest;
}

/**
 * Whether you'd fit standing at `ground` (m) round about `player`: pushed out
 * of everything up past your feet there, you're clear of all of it.
 */
function fitsAt(
    player: THREE.Vector2,
    ground: number,
    colliders: Collider[],
): boolean {
    const inTheWay = colliders.filter((box) => box.top > ground + STEP_UP);
    const pushed = player.clone();
    pushOut(pushed, inTheWay);

    return inTheWay.every(
        (box) => distanceOutside(pushed, box) > BODY_RADIUS - FIT_SLACK,
    );
}

/** How far (m) `point` is outside `box`, seen from above: 0 inside it. */
function distanceOutside(point: THREE.Vector2, box: Collider): number {
    // Into the box's own frame, and how far outside it you are.
    const dx = point.x - box.x;
    const dz = point.y - box.z;
    const u = Math.abs(dx * box.cos + dz * box.sin) - box.halfWidth;
    const v = Math.abs(-dx * box.sin + dz * box.cos) - box.halfDepth;

    return Math.hypot(Math.max(u, 0), Math.max(v, 0));
}
