import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { firstInTheWay, isAimedAt, reachOf } from './pick-up';
import { box, part, post } from './toys';

/**
 * The dartboard in the lounge, to play: three darts stuck in it to begin
 * with. Click the board, or a dart in it, with nothing in your hand, and you
 * pull them all out; click a dart lying somewhere and you pick that one up.
 * At the throwing line, a click with nothing in your hand calls them all
 * back to it, wherever they are, so you needn't walk to the board.
 * Holding darts, a click, at the board too, throws one where the crosshair
 * is, in an arc, a little off the steadier you stand; it sticks in the
 * board and scores, or bounces off whatever else it hits and drops, to be
 * picked up again.
 *
 * The board's rings are its model's own measures, in its own units, round
 * its middle, as seen from in front: x to the right, y up.
 */

/**
 * The rings (model units, its middle out): bullseye, bull, treble and
 * double, whose outside is the board's edge. Nearly twice a real board's,
 * filling its surround up to the numbers, so it's easier to hit.
 */
const BULLSEYE = 2.47;
const BULL = 5.7;
const TREBLE = [18.05, 19.95];
const DOUBLE = [30.4, 32.3];
/** The darts in it to begin with are this far (model units) above its middle. */
const FIRST_DARTS_UP = 23;
/**
 * The board's face, where its rings are, and the face of the ring round
 * them where its numbers go: this far (model units) in front of its middle.
 * The numbers stand this far out from its middle, this big; the model's own
 * are only blocks, so they're hidden (by material name).
 */
const RINGS_FACE = 3.9;
const NUMBERS_FACE = 3.05;
const NUMBERS_OUT = 36;
const NUMBER_SIZE = 5.2;
const MODEL_NUMBERS = 'print';
const NUMBER_COLOR = '#efe6c8';
/**
 * What you aim at lights up, while you hold a dart within this far (m) of
 * the board: this colour, this strongly.
 */
const AIM_REACH_BOARD = 8;
const AIM_COLOR = 0xfff1c4;
const AIM_OPACITY = 0.55;
/**
 * A lamp over the board, as over any real one: this far (m) above its
 * middle and out from the wall, lighting it this brightly, this far.
 */
const LAMP_UP = 0.62;
const LAMP_OUT = 0.32;
const LAMP_COLOR = 0xffe2b8;
const LAMP_INTENSITY = 1.1;
const LAMP_REACH = 2.2;
const LAMP_SHADE = 0x1d3b2a;
/**
 * The numbers round the board, from the top, clockwise; each segment spans
 * this many degrees, the top one centred on straight up.
 */
const SEGMENTS = [
    20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5,
];
const SEGMENT_DEGREES = 360 / 20;
/** How fast (m/s) a dart leaves your hand. */
const THROW_SPEED = 11;
const GRAVITY = new THREE.Vector3(0, -9.81, 0);
/** Scratch for a quivering dart's sway, so none is made anew each frame. */
const quiverTurn = new THREE.Quaternion();
/**
 * Where the dart in your hand is, from your eyes (m: right, up, forward is
 * -z), and how much it's turned: its tip up a little, and in.
 */
const IN_HAND: [number, number, number] = [0.13, -0.1, -0.36];
const IN_HAND_TILT = 0.15;
const IN_HAND_TURN = 0.12;
/**
 * A throw, in your hand: drawn back as you charge it, then forward for
 * this long (s), letting go at the end; the next dart comes up into your
 * hand this long (s) after, taking this long. Where the hand is then, from
 * where it holds a dart (m: right, up, back), and how much higher the tip
 * points (radians): drawn back all the way, at the end of the throw, and
 * below, where the next dart comes up from.
 */
const LETTING_GO = 0.07;
const NEXT_DART_AFTER = 0.18;
const NEXT_DART_RISING = 0.22;
const DRAWN_BACK: Pose = { at: [0, 0.03, 0.08], tilt: 0.35 };
const LET_GO: Pose = { at: [0, 0.01, -0.12], tilt: -0.1 };
const BELOW: Pose = { at: [0, -0.16, 0.03], tilt: 0.3 };
const STILL: Pose = { at: [0, 0, 0], tilt: 0 };
/**
 * A throw's power, built up for as long as you hold the mouse button: full
 * after this long (s). Let go at the sweet spot (this share of full, give
 * or take this much) and it flies where you aim; softer and it drops short,
 * harder and it flies high: this far (radians) for all the power past the
 * sweet spot's edge.
 */
const FULL_CHARGE = 1;
export const SWEET_SPOT = 0.75;
export const SWEET_SPOT_REACH = 0.05;
const POWER_DRIFT = 0.6;
/**
 * A dart never stays on the wire between two parts of the board: it goes
 * into the one it hit, at least this far (model units) in from its edge.
 */
const OFF_THE_WIRE = 0.6;
/** How fast (radians a second) a thrown dart turns round its length, by its flights. */
const ROLL = 18;
/**
 * Stuck in the board, a dart quivers: this far (radians) at first, this
 * many times a second, dying away this quickly (1/s), still after this long
 * (s).
 */
const QUIVER = 0.08;
const QUIVER_RATE = 11;
const QUIVER_DIES = 7;
const QUIVER_SECONDS = 0.7;
/**
 * Called back to your hand, each dart flies there in this long (s), this
 * long (s) after the one before, in an arc this high (m).
 */
const RETURNING = 0.4;
const RETURN_APART = 0.08;
const RETURN_ARC = 0.25;
/** Coming to rest on the floor or a table, it settles in this long (s). */
const SETTLING = 0.25;
/** Without a mat, the throwing line is this far (m) in front of the board. */
const LINE_FROM_BOARD = 2.37;
/** Past this (m) along the crosshair, if nothing's there, it aims at this far. */
const AIM_REACH = 20;
/** How far (m) its tip sinks into the board. */
const SINKS_IN = 0.012;
/**
 * Off anything but the board it bounces back this much of its speed, and
 * after this many bounces, or on anything flat enough to lie on (its
 * surface this close to facing up) slower than this (m/s), it lies still.
 */
const BOUNCE = 0.25;
const MOST_BOUNCES = 4;
const LIES_ON = 0.6;
const LIES_BELOW = 2.5;
/** A dart that's flown this long (s) without hitting anything lies down where it is. */
const LONGEST_FLIGHT = 4;
/** What you click to take a dart: a ball this big (m) round its middle. */
const DART_HIT_RADIUS = 0.1;
/** The first time you come this close (m) to the board, you're told about it. */
const NEAR_THE_BOARD = 2.5;

/**
 * A dart's length (cm), tip to tail, and its barrel's thickness; lying, its
 * middle is this high (m), on its flights.
 */
const LENGTH = 15.5;
const BARREL_RADIUS = 0.35;
const RESTS_ON_FLIGHTS = 0.009;
/** The flights' colours, one per dart, so you can tell them apart. */
const FLIGHTS = [0xc0182a, 0x1d6b3a, 0xd4a531];
const STEEL = 0xb8bcc2;
const TUNGSTEN = 0x6d7178;
const SHAFT = 0x1a1a1a;

/** Where the hand is, from where it holds a dart (m), and its tip's tilt. */
type Pose = { at: [number, number, number]; tilt: number };

/** Where a dart scored: which ring, of which number, and how many points. */
export type DartScore = {
    ring: 'bullseye' | 'bull' | 'treble' | 'double' | 'single' | 'miss';
    segment: number;
    points: number;
};

/** A dart that came down: where (m), what it hit, and, thrown, its score. */
export type DartLanding = {
    at: THREE.Vector3;
    hit: 'board' | 'bounce' | 'lies';
    score: DartScore | null;
};

/**
 * What a throw scored, and the round so far: since you took darts with
 * none in your hand. A round counts for the reward once it's over, if all
 * three darts were thrown in it, each from the throwing line.
 */
export type DartThrow = {
    score: DartScore;
    thrown: number;
    total: number;
    isRoundOver: boolean;
    counts: boolean;
};

/**
 * For the screen: you came near the board for the first time, went to the
 * throwing line (holding this many darts) or off it, took darts (and hold this many, starting a new
 * round or not), one you threw came down, or you now aim at another part of
 * the board (none: off it).
 */
export type DartsEvent =
    | { kind: 'nearBoard' }
    | { kind: 'toTheLine'; holding: number }
    | { kind: 'offTheLine' }
    | { kind: 'taken'; holding: number; isNewRound: boolean }
    | ({ kind: 'thrown' } & DartThrow)
    | { kind: 'aim'; label: string | null };

export type Darts = {
    object: THREE.Object3D;
    /** The dart in your hand, while you hold any: to hang on the camera. */
    held: THREE.Object3D;
    /** Where (m, x and z) you stand to throw: at the end of the mat. */
    line: THREE.Vector2;
    /** The middle of the board (world, m): what you face from the line. */
    middle: THREE.Vector3;
    /** How many darts you have: in your hand, or on their way to it. */
    holding: () => number;
    /**
     * Takes the dart under the crosshair, or, with none in your hand, all of
     * them in the board when it's one of those or the board you point at,
     * from close enough and with nothing in the way; says how many you hold
     * then.
     */
    take: (
        raycaster: THREE.Raycaster,
        scene: THREE.Object3D,
    ) => { holding: number; isNewRound: boolean } | null;
    /**
     * Calls every dart back to your hand, from the board and from wherever
     * they lie, with none in it and none in the air; says how many you'll
     * hold then, for a new round.
     */
    recall: () => { holding: number; isNewRound: boolean } | null;
    /**
     * Starts charging a throw, if you hold a dart and aren't throwing one
     * already: the hand draws back as the power builds. Says whether it
     * started.
     */
    charge: () => boolean;
    /**
     * Throws the dart being charged, with the power built up: let go of at
     * what the crosshair points at then, off by up to `wobble` (radians) as
     * you're moving, from the throwing line or not.
     */
    release: (
        wobble: number,
        ignored: THREE.Object3D[],
        isFromTheLine: boolean,
    ) => void;
    /** Stops charging, without throwing: paused, say. */
    cancel: () => void;
    /**
     * Moves the hand, and flies the darts in the air, through the `scene`
     * as the `camera` sees it (its sprites face that); says whether a dart
     * was let go of, where any came down, what the round is at after each
     * that scored (two can come down in the same frame), whether you've just come near the board for the first time
     * (x, z in metres), what part of the board you aim at, holding a dart
     * (as a dart player writes it: T20, D16, 5, BULL), and how much power a
     * throw being charged has (0 to 1).
     */
    update: (
        seconds: number,
        scene: THREE.Object3D,
        camera: THREE.Camera,
        ignored: THREE.Object3D[],
        player: THREE.Vector2,
    ) => {
        isLetGo: boolean;
        landings: DartLanding[];
        throws: DartThrow[];
        isNearBoard: boolean;
        aim: string | null;
        charge: number | null;
    };
    /**
     * Frees what the scene's cleanup doesn't reach: the aim highlight's
     * shapes for the parts not shown at the time.
     */
    dispose: () => void;
};

type Dart = {
    mesh: THREE.Mesh;
    state:
        | 'held'
        | 'returning'
        | 'flying'
        | 'falling'
        | 'settling'
        | 'stuck'
        | 'lying';
    velocity: THREE.Vector3;
    /** How it tumbles as it falls, about its own axes (radians a second). */
    spin: THREE.Vector3;
    /** How far (radians) it has turned round its length, flying. */
    roll: number;
    seconds: number;
    bounces: number;
    /** Quivering, just stuck in the board: how it stuck, and which way it sways. */
    quiver: {
        seconds: number;
        stuck: THREE.Quaternion;
        across: THREE.Vector3;
    } | null;
    /**
     * On its way back to your hand: for how long (s) so far, from before it
     * set off, and from where and how it was.
     */
    back: {
        seconds: number;
        from: THREE.Vector3;
        fromTurn: THREE.Quaternion;
    } | null;
    /** Settling down to lie still: from where and how, to where and how. */
    settle: {
        seconds: number;
        from: THREE.Vector3;
        fromTurn: THREE.Quaternion;
        to: THREE.Vector3;
        toTurn: THREE.Quaternion;
    } | null;
};

/** What a throw is let go with, as it was when the button was let go. */
type PendingThrow = {
    power: number;
    wobble: number;
    ignored: THREE.Object3D[];
    isFromTheLine: boolean;
};

const FORWARD = new THREE.Vector3(0, 0, 1);
/** The middle of the screen, where the crosshair is. */
const CROSSHAIR = new THREE.Vector2(0, 0);

/**
 * The darts for `board`, thrown from `line` (m, x and z), or from in front
 * of it where there's no mat.
 */
export function buildDarts(
    board: THREE.Object3D,
    line: THREE.Vector2 | null,
): Darts {
    const object = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.4,
        metalness: 0.5,
    });
    const geometries = FLIGHTS.map(dartGeometry);
    darkenTheTwenty(board);
    board.updateWorldMatrix(true, false);
    const boardBox = new THREE.Box3().setFromObject(board);
    const boardMiddle = board.localToWorld(new THREE.Vector3());
    const facing = boardFacing(board);
    const standAt =
        line ??
        new THREE.Vector2(
            boardMiddle.x + facing.x * LINE_FROM_BOARD,
            boardMiddle.z + facing.z * LINE_FROM_BOARD,
        );

    const darts: Dart[] = geometries.map((geometry, i) => {
        const mesh = new THREE.Mesh(geometry, material);
        object.add(mesh);
        // In the board to begin with, round the twenty.
        const angle = Math.PI / 2 + (i - 1) * 0.35;
        const at = board.localToWorld(
            new THREE.Vector3(
                Math.cos(angle) * FIRST_DARTS_UP,
                Math.sin(angle) * FIRST_DARTS_UP,
                0,
            ),
        );
        // Onto its face: from in front of it, back to where it's hit.
        at.addScaledVector(facing, 0.5);
        const surface = new THREE.Raycaster(at, facing.clone().negate());
        const hit = surface.intersectObject(board, true)[0];
        stickIn(
            mesh,
            hit?.point ?? at,
            facing
                .clone()
                .negate()
                .add(new THREE.Vector3(0, -0.15, 0.1 * (i - 1)))
                .normalize(),
        );

        return {
            mesh,
            state: 'stuck',
            velocity: new THREE.Vector3(),
            spin: new THREE.Vector3(),
            roll: 0,
            seconds: 0,
            bounces: 0,
            quiver: null,
            back: null,
            settle: null,
        };
    });

    object.add(lampOver(boardMiddle, facing));
    showNumbers(board);
    const aimed = aimHighlight(board);
    const face = new THREE.Plane().setFromNormalAndCoplanarPoint(
        facing,
        board.localToWorld(new THREE.Vector3(0, 0, RINGS_FACE)),
    );
    const aimedAt = new THREE.Vector3();
    const handAt = new THREE.Vector3();
    const handTurn = new THREE.Quaternion();

    const held = new THREE.Mesh(geometries[0], material);
    held.position.set(...IN_HAND);
    held.rotation.set(IN_HAND_TILT, Math.PI + IN_HAND_TURN, 0);
    held.visible = false;

    /** Along a dart's way each frame, for what it hits; and where you aim. */
    const path = new THREE.Raycaster();
    const aim = new THREE.Raycaster();
    let round = { thrown: 0, total: 0, isFromTheLine: true };
    let wasNear = false;
    /**
     * The hand: holding a dart still, charging a throw (drawing it back),
     * throwing it, empty after letting go (or with none to hold), or
     * bringing the next one up; for how long (s) so far, and the throw it's
     * letting go of.
     */
    let hand: {
        phase: 'still' | 'charging' | 'throwing' | 'empty' | 'rising';
        seconds: number;
        pending: PendingThrow | null;
    } = { phase: 'empty', seconds: NEXT_DART_AFTER, pending: null };
    /** The power built up so far, charging (0 to 1). */
    const power = (): number => Math.min(hand.seconds / FULL_CHARGE, 1);
    const holding = (): number =>
        darts.filter(({ state }) => state === 'held' || state === 'returning')
            .length;
    const toPhase = (phase: typeof hand.phase): void => {
        hand = { ...hand, phase, seconds: 0 };
    };
    /** The hand where it is now, between the poses its phase goes between. */
    const placeHand = (): void => {
        const along = (length: number): number =>
            Math.min(hand.seconds / length, 1);
        // Drawn back as far as the power built up.
        const drawnBack = mix(
            STILL,
            DRAWN_BACK,
            easeOut(hand.pending?.power ?? power()),
        );
        const [from, to, share] =
            hand.phase === 'charging'
                ? [drawnBack, drawnBack, 0]
                : hand.phase === 'throwing'
                  ? [drawnBack, LET_GO, easeIn(along(LETTING_GO))]
                  : hand.phase === 'rising'
                    ? [BELOW, STILL, easeOut(along(NEXT_DART_RISING))]
                    : [STILL, STILL, 0];
        held.position.set(
            ...(IN_HAND.map(
                (rest, i) =>
                    rest + from.at[i] + (to.at[i] - from.at[i]) * share,
            ) as [number, number, number]),
        );
        held.rotation.set(
            IN_HAND_TILT + from.tilt + (to.tilt - from.tilt) * share,
            Math.PI + IN_HAND_TURN,
            0,
        );
    };
    /** Lets go of the dart drawn back, at what the crosshair points at now. */
    const letGo = (
        { power: thrownWith, wobble, ignored, isFromTheLine }: PendingThrow,
        scene: THREE.Object3D,
        camera: THREE.Camera,
    ): void => {
        const dart = darts.find(({ state }) => state === 'held');

        if (!dart) {
            return;
        }

        aim.setFromCamera(CROSSHAIR, camera);
        const { ray } = aim;
        const hit = firstInTheWay(aim, scene, [object, held, ...ignored]);
        const target = hit
            ? hit.point.clone()
            : ray.at(AIM_REACH, new THREE.Vector3());
        // Off by a little, round the line you aim along.
        const off = new THREE.Vector3(
            gaussian(),
            gaussian(),
            gaussian(),
        ).projectOnPlane(ray.direction);
        const distance = target.distanceTo(ray.origin);
        target.addScaledVector(off, wobble * distance);
        // Too soft, it drops short; too hard, it flies high.
        const pastSweetSpot = thrownWith - SWEET_SPOT;
        target.y +=
            Math.sign(pastSweetSpot) *
            Math.max(Math.abs(pastSweetSpot) - SWEET_SPOT_REACH, 0) *
            POWER_DRIFT *
            distance;

        const from = held.getWorldPosition(new THREE.Vector3());
        const time = from.distanceTo(target) / THROW_SPEED;
        dart.velocity
            .subVectors(target, from)
            .divideScalar(time)
            .addScaledVector(GRAVITY, -time / 2);
        dart.mesh.position.copy(from);
        dart.mesh.quaternion.setFromUnitVectors(
            FORWARD,
            dart.velocity.clone().normalize(),
        );
        dart.mesh.visible = true;
        dart.state = 'flying';
        dart.seconds = 0;
        dart.bounces = 0;
        dart.roll = Math.random() * Math.PI * 2;
        round.thrown++;
        round.isFromTheLine &&= isFromTheLine;
    };

    return {
        object,
        held,
        line: standAt,
        middle: boardMiddle,
        holding,
        take: (raycaster, scene) => {
            const lying = darts
                .filter(({ state }) => state === 'stuck' || state === 'lying')
                .map((dart) => ({
                    dart,
                    distance: reachOf(
                        raycaster,
                        middleOf(dart.mesh),
                        DART_HIT_RADIUS,
                    ),
                }))
                .filter(
                    (
                        candidate,
                    ): candidate is { dart: Dart; distance: number } =>
                        candidate.distance !== null &&
                        !firstInTheWay(
                            raycaster,
                            scene,
                            [candidate.dart.mesh],
                            candidate.distance,
                        ),
                )
                .sort((first, second) => first.distance - second.distance);
            const isInBoard = ({ state }: Dart): boolean => state === 'stuck';
            const pointed = lying[0]?.dart;
            let taken: Dart[] = [];

            if (pointed && !isInBoard(pointed)) {
                taken = [pointed];
            } else if (
                // Holding darts, a click at the board throws one: it
                // doesn't take back the one just thrown.
                holding() === 0 &&
                (pointed || isAimedAt(raycaster, scene, board, boardBox))
            ) {
                taken = darts.filter(isInBoard);
            }

            if (taken.length === 0) {
                return null;
            }

            const isNewRound = holding() === 0;

            if (isNewRound) {
                round = { thrown: 0, total: 0, isFromTheLine: true };
            }

            for (const dart of taken) {
                dart.state = 'held';
                dart.mesh.visible = false;
                dart.quiver = null;
                dart.settle = null;
            }

            // An empty hand brings them up at once.
            if (hand.phase === 'empty') {
                hand.seconds = NEXT_DART_AFTER;
            }

            return { holding: holding(), isNewRound };
        },
        recall: () => {
            if (
                holding() > 0 ||
                darts.some(
                    ({ state }) => state === 'flying' || state === 'falling',
                )
            ) {
                return null;
            }

            round = { thrown: 0, total: 0, isFromTheLine: true };

            darts.forEach((dart, i) => {
                dart.state = 'returning';
                dart.mesh.visible = true;
                dart.quiver = null;
                dart.settle = null;
                dart.back = {
                    seconds: -i * RETURN_APART,
                    from: dart.mesh.position.clone(),
                    fromTurn: dart.mesh.quaternion.clone(),
                };
            });

            return { holding: holding(), isNewRound: true };
        },
        charge: () => {
            if (hand.phase !== 'still' || holding() === 0) {
                return false;
            }

            toPhase('charging');

            return true;
        },
        release: (wobble, ignored, isFromTheLine) => {
            if (hand.phase !== 'charging') {
                return;
            }

            hand.pending = {
                power: power(),
                wobble,
                ignored,
                isFromTheLine,
            };
            toPhase('throwing');
        },
        cancel: () => {
            if (hand.phase === 'charging') {
                toPhase('still');
            }
        },
        update: (seconds, scene, camera, ignored, player) => {
            const landings: DartLanding[] = [];
            path.camera = camera;
            const throws: DartThrow[] = [];
            let isLetGo = false;
            const notThese = [object, held, ...ignored];

            // The hand, on through its throw, and the next dart up.
            hand.seconds += seconds;

            if (hand.phase === 'throwing' && hand.seconds >= LETTING_GO) {
                placeHand();
                held.updateWorldMatrix(true, false);

                if (hand.pending) {
                    letGo(hand.pending, scene, camera);
                    isLetGo = true;
                }

                hand.pending = null;
                toPhase('empty');
            } else if (
                hand.phase === 'empty' &&
                hand.seconds >= NEXT_DART_AFTER &&
                darts.some(({ state }) => state === 'held') &&
                !darts.some(({ state }) => state === 'returning')
            ) {
                toPhase('rising');
            } else if (
                hand.phase === 'rising' &&
                hand.seconds >= NEXT_DART_RISING
            ) {
                toPhase('still');
            }

            const next = darts.find(({ state }) => state === 'held');
            held.visible = hand.phase !== 'empty' && !!next;

            if (next) {
                held.geometry = next.mesh.geometry;
            }

            placeHand();
            held.updateWorldMatrix(true, false);
            held.getWorldPosition(handAt);
            held.getWorldQuaternion(handTurn);

            for (const dart of darts) {
                comeBack(dart, seconds, handAt, handTurn);
                quiver(dart, seconds);
                settle(dart, seconds);

                if (dart.state !== 'flying' && dart.state !== 'falling') {
                    continue;
                }

                const landing = fly(
                    dart,
                    seconds,
                    path,
                    scene,
                    notThese,
                    board,
                );

                if (!landing) {
                    continue;
                }

                landings.push(landing);

                if (landing.score) {
                    round.total += landing.score.points;
                    const isRoundOver =
                        holding() === 0 &&
                        !darts.some(({ state }) => state === 'flying');
                    throws.push({
                        score: landing.score,
                        thrown: round.thrown,
                        total: round.total,
                        isRoundOver,
                        counts:
                            isRoundOver &&
                            round.thrown === darts.length &&
                            round.isFromTheLine,
                    });
                }
            }

            const toBoard = Math.hypot(
                player.x - boardMiddle.x,
                player.y - boardMiddle.z,
            );
            const isNear = toBoard < NEAR_THE_BOARD;
            const isNearBoard = isNear && !wasNear;
            wasNear ||= isNear;

            // What the crosshair is on, holding a dart near enough.
            let part: BoardPart | null = null;

            if (holding() > 0 && toBoard < AIM_REACH_BOARD) {
                aim.setFromCamera(CROSSHAIR, camera);

                if (aim.ray.intersectPlane(face, aimedAt)) {
                    const { x, y } = board.worldToLocal(aimedAt);
                    part = partAt(x, y);
                }
            }

            aimed.show(part);

            return {
                isLetGo,
                landings,
                throws,
                isNearBoard,
                aim: part ? part.label : null,
                charge: hand.phase === 'charging' ? power() : null,
            };
        },
        dispose: aimed.dispose,
    };
}

/**
 * Moves a dart in the air on by `seconds`: flying, it sticks in the board
 * or bounces off what else it hits; falling, it bounces on until it lies
 * still. Says where it came down, if it did, and, the first time it hits
 * something after it's thrown, what it scored.
 */
function fly(
    dart: Dart,
    seconds: number,
    raycaster: THREE.Raycaster,
    scene: THREE.Object3D,
    notThese: THREE.Object3D[],
    board: THREE.Object3D,
): DartLanding | null {
    const { mesh, velocity } = dart;
    // Exactly on its arc, however long the frame: so it lands where aimed.
    const from = mesh.position.clone();
    const to = from
        .clone()
        .addScaledVector(velocity, seconds)
        .addScaledVector(GRAVITY, (seconds * seconds) / 2);
    velocity.addScaledVector(GRAVITY, seconds);
    dart.seconds += seconds;
    const path = to.clone().sub(from);
    const length = path.length();
    raycaster.set(from, path.normalize());
    const hit =
        length > 0
            ? firstInTheWay(raycaster, scene, notThese, length, 0)
            : null;
    const isThrown = dart.state === 'flying';
    const missed: DartScore | null = isThrown
        ? { ring: 'miss', segment: 0, points: 0 }
        : null;

    if (!hit) {
        mesh.position.copy(to);

        if (isThrown) {
            dart.roll += ROLL * seconds;
            mesh.quaternion.setFromUnitVectors(
                FORWARD,
                velocity.clone().normalize(),
            );
            mesh.rotateZ(dart.roll);
        } else {
            mesh.rotateX(dart.spin.x * seconds);
            mesh.rotateY(dart.spin.y * seconds);
        }

        // Lost in the air (out of a window, say): thrown, that's a miss,
        // so the round still ends.
        if (dart.seconds > LONGEST_FLIGHT) {
            liesDown(dart, mesh.position, new THREE.Vector3(0, 1, 0));

            return { at: mesh.position.clone(), hit: 'lies', score: missed };
        }

        return null;
    }

    const isOnBoard = isThrown && isPartOf(hit.object, board);
    const score = isOnBoard ? scoreAt(board, hit.point) : null;

    if (score && score.ring !== 'miss') {
        dart.state = 'stuck';
        stickIn(mesh, offTheWire(board, hit.point), path);
        mesh.rotateZ(dart.roll);
        const sway = Math.random() * Math.PI * 2;
        dart.quiver = {
            seconds: 0,
            stuck: mesh.quaternion.clone(),
            across: new THREE.Vector3(Math.cos(sway), Math.sin(sway), 0),
        };

        return { at: hit.point.clone(), hit: 'board', score };
    }

    const normal = hit.face
        ? hit.face.normal.clone().transformDirection(placeOf(hit))
        : new THREE.Vector3(0, 1, 0);

    // Facing the way it came from, whichever side of the surface that is.
    if (normal.dot(path) > 0) {
        normal.negate();
    }

    if (
        (normal.y > LIES_ON && velocity.length() < LIES_BELOW) ||
        dart.bounces >= MOST_BOUNCES
    ) {
        liesDown(dart, hit.point, normal);

        return { at: hit.point.clone(), hit: 'lies', score: missed };
    }

    velocity
        .reflect(normal)
        .multiplyScalar(BOUNCE)
        .addScaledVector(normal, 0.3);
    mesh.position.copy(hit.point).addScaledVector(normal, 0.01);
    dart.state = 'falling';
    dart.bounces++;
    dart.spin.set(gaussian() * 12, gaussian() * 12, 0);

    return { at: hit.point.clone(), hit: 'bounce', score: missed };
}

/**
 * Where what was hit stands in the world: for one copy of furniture drawn
 * many times over (see `instanceRepeatedFurniture`), that copy's place.
 */
function placeOf(hit: THREE.Intersection): THREE.Matrix4 {
    const { object, instanceId } = hit;

    if (!(object instanceof THREE.InstancedMesh) || instanceId === undefined) {
        return object.matrixWorld;
    }

    return object
        .getMatrixAt(instanceId, new THREE.Matrix4())
        .premultiply(object.matrixWorld);
}

/** Sticks a dart in at `point`, along `direction`, its tip sunk in a little. */
function stickIn(
    mesh: THREE.Mesh,
    point: THREE.Vector3,
    direction: THREE.Vector3,
): void {
    const along = direction.clone().normalize();
    mesh.position.copy(point).addScaledVector(along, SINKS_IN);
    mesh.quaternion.setFromUnitVectors(FORWARD, along);
}

/**
 * Lays a dart down on its side, on the surface at `point` facing `up`: its
 * flights turned to an X, raised enough for them to rest on it. It settles
 * there, from how it came down, rather than lying there at once.
 */
function liesDown(dart: Dart, point: THREE.Vector3, up: THREE.Vector3): void {
    dart.state = 'settling';
    // The way it was going, along the surface: it falls over that way.
    const across = dart.velocity
        .clone()
        .add(new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5))
        .projectOnPlane(up)
        .normalize();
    dart.velocity.set(0, 0, 0);
    const lying = new THREE.Object3D();
    lying.position.copy(point).addScaledVector(up, RESTS_ON_FLIGHTS);
    // Along the surface, and back half its length, so it lies round where it hit.
    lying.quaternion.setFromUnitVectors(FORWARD, across);
    lying.rotateZ(Math.PI / 4);
    lying.position.addScaledVector(across, LENGTH / 200);
    dart.settle = {
        seconds: 0,
        from: dart.mesh.position.clone(),
        fromTurn: dart.mesh.quaternion.clone(),
        to: lying.position,
        toTurn: lying.quaternion,
    };
}

/**
 * Moves a dart called back on by `seconds`, in an arc to your hand
 * (`handAt`, turned `handTurn`, world), where it's held.
 */
function comeBack(
    dart: Dart,
    seconds: number,
    handAt: THREE.Vector3,
    handTurn: THREE.Quaternion,
): void {
    const { back, mesh } = dart;

    if (!back) {
        return;
    }

    back.seconds += seconds;
    const along = THREE.MathUtils.clamp(back.seconds / RETURNING, 0, 1);
    const share = along * along * (3 - 2 * along);
    mesh.position.lerpVectors(back.from, handAt, share);
    mesh.position.y += Math.sin(Math.PI * share) * RETURN_ARC;
    mesh.quaternion.slerpQuaternions(back.fromTurn, handTurn, share);

    if (along === 1) {
        dart.back = null;
        dart.state = 'held';
        mesh.visible = false;
    }
}

/** Moves a settling dart on by `seconds`, down to lie still. */
function settle(dart: Dart, seconds: number): void {
    const { settle: settling, mesh } = dart;

    if (!settling) {
        return;
    }

    settling.seconds += seconds;
    const share = easeOut(Math.min(settling.seconds / SETTLING, 1));
    mesh.position.lerpVectors(settling.from, settling.to, share);
    mesh.quaternion.slerpQuaternions(settling.fromTurn, settling.toTurn, share);

    if (share === 1) {
        dart.settle = null;
        dart.state = 'lying';
    }
}

/** Sways a dart just stuck in the board, round its tip, dying away. */
function quiver(dart: Dart, seconds: number): void {
    const { quiver: quivering, mesh } = dart;

    if (!quivering) {
        return;
    }

    quivering.seconds += seconds;
    const t = quivering.seconds;
    const angle =
        QUIVER *
        Math.exp(-QUIVER_DIES * t) *
        Math.sin(2 * Math.PI * QUIVER_RATE * t);
    mesh.quaternion
        .copy(quivering.stuck)
        .multiply(quiverTurn.setFromAxisAngle(quivering.across, angle));

    if (t >= QUIVER_SECONDS) {
        mesh.quaternion.copy(quivering.stuck);
        dart.quiver = null;
    }
}

/** A pose `share` of the way from `from` to `to`. */
function mix(from: Pose, to: Pose, share: number): Pose {
    return {
        at: from.at.map((value, i) => value + (to.at[i] - value) * share) as [
            number,
            number,
            number,
        ],
        tilt: from.tilt + (to.tilt - from.tilt) * share,
    };
}

/** 0 to 1, quick at first and slowing to a stop. */
function easeOut(share: number): number {
    return 1 - (1 - share) ** 3;
}

/** 0 to 1, slow at first and quickening. */
function easeIn(share: number): number {
    return share ** 2;
}

/**
 * A part of the board you can hit: what it scores, as a dart player writes
 * it, and where it lies (model units out from the middle, and degrees round
 * from the right, anticlockwise), to light it up.
 */
type BoardPart = {
    score: DartScore;
    label: string;
    inner: number;
    outer: number;
    from: number;
    span: number;
};

/** What a dart scores in the board at `point` (world, m). */
export function scoreAt(
    board: THREE.Object3D,
    point: THREE.Vector3,
): DartScore {
    const { x, y } = board.worldToLocal(point.clone());

    return partAt(x, y)?.score ?? { ring: 'miss', segment: 0, points: 0 };
}

/**
 * Where a dart that hit the board at `point` (world, m) goes in: inside the
 * part it hit, never on the wire round it, so you can see what it scored.
 */
function offTheWire(
    board: THREE.Object3D,
    point: THREE.Vector3,
): THREE.Vector3 {
    const local = board.worldToLocal(point.clone());
    const part = partAt(local.x, local.y);

    if (!part) {
        return point;
    }

    const margin = Math.min(OFF_THE_WIRE, (part.outer - part.inner) / 3);
    const radius = THREE.MathUtils.clamp(
        Math.hypot(local.x, local.y),
        part.inner === 0 ? 0 : part.inner + margin,
        part.outer - margin,
    );
    let angle = Math.atan2(local.y, local.x);

    if (part.span < 360) {
        const from = THREE.MathUtils.degToRad(part.from);
        const span = THREE.MathUtils.degToRad(part.span);
        const sideways = Math.min(margin / Math.max(radius, 1e-3), span / 3);
        const round =
            (((angle - from) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        angle = from + THREE.MathUtils.clamp(round, sideways, span - sideways);
    }

    local.x = Math.cos(angle) * radius;
    local.y = Math.sin(angle) * radius;

    return board.localToWorld(local);
}

/** The part of the board at (x, y), model units from its middle; none off it. */
function partAt(x: number, y: number): BoardPart | null {
    const radius = Math.hypot(x, y);
    const whole = { from: 0, span: 360 };

    if (radius <= BULLSEYE) {
        return {
            score: { ring: 'bullseye', segment: 25, points: 50 },
            label: 'BULLSEYE',
            inner: 0,
            outer: BULLSEYE,
            ...whole,
        };
    }

    if (radius <= BULL) {
        return {
            score: { ring: 'bull', segment: 25, points: 25 },
            label: 'BULL',
            inner: BULLSEYE,
            outer: BULL,
            ...whole,
        };
    }

    if (radius > DOUBLE[1]) {
        return null;
    }

    // Clockwise from straight up, half a segment on, so the top one is 0.
    const degrees =
        (90 - (Math.atan2(y, x) * 180) / Math.PI + SEGMENT_DEGREES / 2 + 720) %
        360;
    const index = Math.floor(degrees / SEGMENT_DEGREES);
    const segment = SEGMENTS[index];
    const slice = {
        from: 90 - (index + 0.5) * SEGMENT_DEGREES,
        span: SEGMENT_DEGREES,
    };

    if (radius >= DOUBLE[0]) {
        return {
            score: { ring: 'double', segment, points: segment * 2 },
            label: `D${segment}`,
            inner: DOUBLE[0],
            outer: DOUBLE[1],
            ...slice,
        };
    }

    if (radius >= TREBLE[0] && radius <= TREBLE[1]) {
        return {
            score: { ring: 'treble', segment, points: segment * 3 },
            label: `T${segment}`,
            inner: TREBLE[0],
            outer: TREBLE[1],
            ...slice,
        };
    }

    const isInner = radius < TREBLE[0];

    return {
        score: { ring: 'single', segment, points: segment },
        label: `${segment}`,
        inner: isInner ? BULL : TREBLE[1],
        outer: isInner ? TREBLE[0] : DOUBLE[0],
        ...slice,
    };
}

/**
 * Lights up the part of the `board` you aim at, just in front of its face;
 * the shapes are made once each, as they're first aimed at.
 */
function aimHighlight(board: THREE.Object3D): {
    show: (part: BoardPart | null) => void;
    dispose: () => void;
} {
    const shapes = new Map<string, THREE.BufferGeometry>();
    const mesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshBasicMaterial({
            color: AIM_COLOR,
            transparent: true,
            opacity: AIM_OPACITY,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
        }),
    );
    mesh.position.z = RINGS_FACE + 0.1;
    mesh.visible = false;
    // Not something a dart, or your click, can hit.
    mesh.raycast = () => {};
    board.add(mesh);
    let shown: string | null = null;

    return {
        show: (part) => {
            mesh.visible = part !== null;

            if (!part) {
                return;
            }

            // By where it lies, not its label: the singles inside and
            // outside the treble ring are both "20", but not the same band.
            const key = `${part.label}:${part.inner}`;

            if (key === shown) {
                return;
            }

            shown = key;
            let shape = shapes.get(key);

            if (!shape) {
                shape = new THREE.RingGeometry(
                    part.inner,
                    part.outer,
                    part.span === 360 ? 32 : 6,
                    1,
                    THREE.MathUtils.degToRad(part.from),
                    THREE.MathUtils.degToRad(part.span),
                );
                shapes.set(key, shape);
            }

            mesh.geometry = shape;
        },
        dispose: () => {
            shapes.forEach((shape) => shape.dispose());
            shapes.clear();
        },
    };
}

/** How far (model units) out from the middle the single above the twenty is checked. */
const TWENTY_CHECKED_AT = (TREBLE[1] + DOUBLE[0]) / 2;
/** Lighter than this (0 to 1), the twenty is the wrong colour. */
const LIGHT = 0.5;

/**
 * On a real board the twenty is dark, with a red double and treble. Where
 * the `board`'s model has it light (green rings), its segments are turned
 * one on, so the colours line up with the numbers; the bull, the ring round
 * them and the board behind stay as they are. A model that's right already
 * is left alone.
 */
function darkenTheTwenty(board: THREE.Object3D): void {
    board.updateWorldMatrix(true, true);
    const toBoard = board.matrixWorld.clone().invert();
    const above = board.localToWorld(
        new THREE.Vector3(0, TWENTY_CHECKED_AT, RINGS_FACE + 5),
    );
    const behind = board.localToWorld(
        new THREE.Vector3(0, TWENTY_CHECKED_AT, -RINGS_FACE),
    );
    const hit = new THREE.Raycaster(
        above,
        behind.sub(above).normalize(),
    ).intersectObject(board, true)[0];

    if (!hit?.face || !(hit.object instanceof THREE.Mesh)) {
        return;
    }

    const materials = [hit.object.material].flat();
    const material = materials[hit.face.materialIndex] ?? materials[0];
    const color: THREE.Color | undefined = material?.color;
    const hsl = { h: 0, s: 0, l: 0 };

    if (!color || color.getHSL(hsl).l < LIGHT) {
        return;
    }

    const turn = new THREE.Matrix4().makeRotationZ(
        THREE.MathUtils.degToRad(SEGMENT_DEGREES),
    );
    const corner = new THREE.Vector3();
    const inBoard = new THREE.Matrix4();
    const fromBoard = new THREE.Matrix4();
    const turnInMesh = new THREE.Matrix4();
    const turnNormal = new THREE.Matrix3();

    board.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) {
            return;
        }

        // Its own copy: the model's shapes may be shared with another.
        const geometry = child.geometry.clone();
        child.geometry = geometry;
        const position = geometry.getAttribute('position');
        const normal = geometry.getAttribute('normal');
        inBoard.multiplyMatrices(toBoard, child.matrixWorld);
        fromBoard.copy(inBoard).invert();
        turnInMesh.multiplyMatrices(fromBoard, turn).multiply(inBoard);
        turnNormal.getNormalMatrix(turnInMesh);
        const count = geometry.index ? 0 : position.count;

        // Triangle by triangle (an OBJ's aren't shared), the segments only:
        // every corner between the bull and the outside of the double.
        for (let first = 0; first + 2 < count; first += 3) {
            let isSegment = true;

            for (let i = first; i < first + 3 && isSegment; i++) {
                corner.fromBufferAttribute(position, i).applyMatrix4(inBoard);
                const radius = Math.hypot(corner.x, corner.y);
                isSegment = radius > BULL - 0.01 && radius < DOUBLE[1] + 0.01;
            }

            if (!isSegment) {
                continue;
            }

            for (let i = first; i < first + 3; i++) {
                corner.fromBufferAttribute(position, i).applyMatrix4(turnInMesh);
                position.setXYZ(i, corner.x, corner.y, corner.z);

                if (normal) {
                    corner
                        .fromBufferAttribute(normal, i)
                        .applyMatrix3(turnNormal)
                        .normalize();
                    normal.setXYZ(i, corner.x, corner.y, corner.z);
                }
            }
        }

        position.needsUpdate = true;

        if (normal) {
            normal.needsUpdate = true;
        }

        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
    });
}

/**
 * Readable numbers round the `board`, where its model has only blocks: on a
 * see-through disc just in front of the ring round its rings, each upright.
 */
function showNumbers(board: THREE.Object3D): void {
    board.traverse((child) => {
        if (child instanceof THREE.Mesh) {
            for (const material of [child.material].flat()) {
                if (material.name === MODEL_NUMBERS) {
                    material.visible = false;
                }
            }
        }
    });

    const size = 1024;
    const across = (NUMBERS_OUT + NUMBER_SIZE) * 2;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');

    if (!context) {
        return;
    }

    const perUnit = size / across;
    context.fillStyle = NUMBER_COLOR;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `bold ${Math.round(NUMBER_SIZE * perUnit * 1.25)}px Georgia, serif`;

    SEGMENTS.forEach((segment, i) => {
        const angle = THREE.MathUtils.degToRad(90 - i * SEGMENT_DEGREES);
        context.fillText(
            `${segment}`,
            size / 2 + Math.cos(angle) * NUMBERS_OUT * perUnit,
            size / 2 - Math.sin(angle) * NUMBERS_OUT * perUnit,
        );
    });

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const numbers = new THREE.Mesh(
        new THREE.PlaneGeometry(across, across),
        new THREE.MeshStandardMaterial({
            map: texture,
            transparent: true,
            depthWrite: false,
            roughness: 0.8,
        }),
    );
    numbers.position.z = NUMBERS_FACE;
    numbers.raycast = () => {};
    board.add(numbers);
}

/**
 * A lamp over the board, out from the wall on a short arm: its shade, its
 * glowing bulb and its light, aimed at the board's `middle` (world, m),
 * which faces `facing`. It throws no shadow (one more would cost every
 * frame), and lights only what's near.
 */
function lampOver(
    middle: THREE.Vector3,
    facing: THREE.Vector3,
): THREE.Object3D {
    const lamp = new THREE.Group();
    const at = middle
        .clone()
        .add(new THREE.Vector3(0, LAMP_UP, 0))
        .addScaledVector(facing, LAMP_OUT);
    const wall = middle.clone().add(new THREE.Vector3(0, LAMP_UP + 0.04, 0));
    const shade = new THREE.MeshStandardMaterial({
        color: LAMP_SHADE,
        roughness: 0.5,
        metalness: 0.4,
        side: THREE.DoubleSide,
    });

    // The arm, from the wall out to the shade.
    const armLength = wall.distanceTo(at);
    const arm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, armLength, 8),
        shade,
    );
    arm.position.lerpVectors(wall, at, 0.5);
    arm.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        at.clone().sub(wall).normalize(),
    );

    // The shade, open towards the board, and the bulb in it.
    const towards = middle.clone().sub(at).normalize();
    const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.07, 0.09, 20, 1, true),
        shade,
    );
    cone.position.copy(at);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), towards);
    const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.022, 12, 8),
        new THREE.MeshBasicMaterial({ color: LAMP_COLOR }),
    );
    bulb.position.copy(at).addScaledVector(towards, 0.02);

    const light = new THREE.SpotLight(
        LAMP_COLOR,
        LAMP_INTENSITY,
        LAMP_REACH,
        THREE.MathUtils.degToRad(40),
        0.6,
        2,
    );
    light.position.copy(bulb.position);
    light.target.position.copy(middle);
    lamp.add(arm, cone, bulb, light, light.target);

    return lamp;
}

/** The way the board's face looks out (world). */
function boardFacing(board: THREE.Object3D): THREE.Vector3 {
    return new THREE.Vector3(0, 0, 1).transformDirection(board.matrixWorld);
}

/** The middle of a dart (world), halfway from its tip to its tail. */
function middleOf(mesh: THREE.Mesh): THREE.Vector3 {
    return mesh.localToWorld(new THREE.Vector3(0, 0, -LENGTH / 200));
}

function isPartOf(object: THREE.Object3D, whole: THREE.Object3D): boolean {
    for (let at: THREE.Object3D | null = object; at; at = at.parent) {
        if (at === whole) {
            return true;
        }
    }

    return false;
}

/** About 0, mostly within 1 either way: a normal distribution's. */
function gaussian(): number {
    return (
        Math.sqrt(-2 * Math.log(1 - Math.random())) *
        Math.cos(2 * Math.PI * Math.random())
    );
}

/**
 * A steel-tip dart, in metres: its tip at the origin, pointing along +z, the
 * tungsten barrel with its grip rings, a black shaft and crossed flights in
 * `flights`' colour behind.
 */
function dartGeometry(flights: number): THREE.BufferGeometry {
    // Built upright in cm, the tail at y = 0 and the tip at the top.
    const parts = [
        box([0.06, 4, 2.6], flights, [0, 2, 0]),
        box([2.6, 4, 0.06], flights, [0, 2, 0]),
        post(0.15, 4, SHAFT, [0, 3.5, 0]),
        post(0.3, 0.5, TUNGSTEN, [0, 7.5, 0], BARREL_RADIUS),
        post(BARREL_RADIUS, 4, TUNGSTEN, [0, 8, 0]),
        ...[0, 1, 2].map((ring) =>
            post(BARREL_RADIUS + 0.04, 0.3, STEEL, [0, 9 + ring * 0.9, 0]),
        ),
        post(BARREL_RADIUS, 0.5, TUNGSTEN, [0, 12, 0], 0.15),
        part(new THREE.ConeGeometry(0.1, 3, 8).translate(0, 14, 0), STEEL),
    ];

    return mergeGeometries(parts)
        .translate(0, -LENGTH, 0)
        .rotateX(Math.PI / 2)
        .scale(0.01, 0.01, 0.01);
}
