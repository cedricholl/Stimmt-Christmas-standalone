import * as THREE from 'three';
import { blobShadow } from '@/lib/office-game/blob-shadow';
import type { BlobShadow } from '@/lib/office-game/blob-shadow';
import { elfHat, unseededRandom } from '@/lib/office-game/elf-hats';
import { createGameSounds } from '@/lib/office-game/sounds';
import { endAr } from './support';
import type { ArSource } from './support';

/**
 * The elf hats hunted in your own room, through the phone's camera: they
 * float round you, bobbing and turning as in the office, and you tap one to
 * take it. In WebXR's AR they stay where they are as you walk through the
 * room; on the camera alone (an iPhone) they're round you as you turn, and
 * the motion sensor turns the view with the phone.
 */

/** How many hats there are to find. */
export const AR_HATS = 8;

const CM = 0.01;
/** As big as the 30 cm model: in a room, from metres off, smaller is lost. */
const HAT_SCALE = 1;
/** What you have to tap: a ball this big (m) round the middle of a hat. */
const HIT_RADIUS = 0.28;
const HIT_LIFT = 0.13;
/**
 * How far (m) from where you stand they're put: in AR, near enough for a
 * living room; on the camera, where they can't come nearer, a little further.
 */
const XR_DISTANCE = { near: 0.9, far: 2.3 };
const CAMERA_DISTANCE = { near: 1.8, far: 3 };
/**
 * How high (m) above the floor, two hats at each: on it, at a coffee table,
 * a desk, and up on a shelf. Spread out like that, you look down and up.
 */
const HEIGHTS: Array<[number, number]> = [
    [0, 0],
    [0, 0],
    [0.35, 0.55],
    [0.35, 0.55],
    [0.75, 1.05],
    [0.75, 1.05],
    [1.35, 1.75],
    [1.35, 1.75],
];
/**
 * Where your eyes are (m), more or less, holding up a phone: for where the
 * floor is when the browser doesn't say, and on the camera alone.
 */
const EYES = 1.4;
/** Round you, each hat this much (radians) off its even share of the circle. */
const ANGLE_JITTER = 0.45;
/** How fast a hat turns (radians a second), and how far it bobs (m). */
const SPIN = 0.8;
const BOB = 0.03;
const BOB_SPEED = 2;
/** A taken hat swells and shrinks away in this long (s). */
const TAKEN_FOR = 0.4;
/** The soft shadow under a hat, on the floor: this wide round (m). */
const SHADOW_RADIUS = 0.14;
const SHADOW_FADES_AT = 0.6;
/**
 * How wide (degrees) a phone's camera sees along the long side of its
 * picture, more or less: so a hat on the screen moves with the room as the
 * phone turns.
 */
const CAMERA_LONG_FOV = 65;
/** How fast the view follows the motion sensor: it shakes less, a little later. */
const MOTION_SMOOTHING = 18;
/** How far (radians) a swipe across the screen turns, per CSS px. */
const SWIPE_TURN = 0.005;
/** A finger lifted within this far (CSS px) of where it went down is a tap. */
const TAP_SLOP = 12;
/**
 * The arrow to the next hat shows while that hat is off the screen or
 * this close to its edge (of -1 to 1 across).
 */
const IN_VIEW = 0.85;

export type ArHuntEvents = {
    /** You took a hat: now you have `found` of `total`, with the clock at `elapsedMs`. */
    onHatFound: (found: number, total: number, elapsedMs: number) => void;
    /** The AR was ended by the phone, not the game: its back button, say. */
    onEnded: () => void;
    /**
     * The motion sensor said nothing (none, or not allowed): you swipe
     * across the screen to look round.
     */
    onSwipeToLook: () => void;
};

export type ArHunt = {
    /** How long (ms) you've been hunting: 0 until the hats are out, and stopped at the last. */
    elapsedMs: () => number;
    /** A new hunt: the hats out again, put round where you stand now, the clock at zero. */
    restart: () => void;
    dispose: () => void;
};

type Hat = {
    mesh: THREE.Mesh;
    shadow: BlobShadow | null;
    /** Where it stands (m), at the foot of its bob. */
    at: THREE.Vector3;
    phase: number;
    /** When (s of the hunt's time) it was taken; null while it's still out. */
    takenAt: number | null;
};

/**
 * Starts the hunt on what `beginAr` started: in `container`, which it fills,
 * with `guide`, an arrow pointing right, turned and moved to the edge of the
 * screen towards the next hat while that one is out of view.
 */
export async function startArHunt(
    container: HTMLElement,
    source: ArSource,
    guide: HTMLElement,
    events: ArHuntEvents,
): Promise<ArHunt> {
    const isXr = source.mode === 'xr';
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.className = 'absolute inset-0 size-full touch-none';

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff6e8, 0x3a3a3a, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(1, 3, 2);
    scene.add(sun);

    const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 50);
    camera.rotation.order = 'YXZ';
    camera.position.set(0, EYES, 0);

    /** Where the floor is (y, m): null where it's only guessed, so no shadows there. */
    let floor: number | null = null;
    let video: HTMLVideoElement | null = null;

    if (source.mode === 'xr') {
        const { session } = source;
        // The floor where the browser knows it; else the room as it was
        // where the phone started, the floor guessed below it.
        const hasFloor = await session.requestReferenceSpace('local-floor').then(
            () => true,
            () => false,
        );
        renderer.xr.enabled = true;
        renderer.xr.setReferenceSpaceType(hasFloor ? 'local-floor' : 'local');
        floor = hasFloor ? 0 : null;

        try {
            await renderer.xr.setSession(session);
        } catch (error) {
            renderer.dispose();
            endAr(source);
            throw error;
        }
    } else {
        video = document.createElement('video');
        video.className = 'absolute inset-0 size-full object-cover';
        video.muted = true;
        video.playsInline = true;
        video.setAttribute('playsinline', '');
        video.srcObject = source.stream;
        container.append(video);
        // Muted and inline, it may play by itself: should it not, a tap does.
        video.play().catch(() => {});
    }

    // Not in AR, where the browser shows the room and the hats itself, and
    // the canvas would lie blank over them in the overlay.
    if (!isXr) {
        container.append(renderer.domElement);
    }

    const sounds = createGameSounds({ hasAmbience: false });
    const geometry = elfHat();
    const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.75,
    });
    const hats: Hat[] = Array.from({ length: AR_HATS }, () => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.visible = false;
        const shadow =
            floor === null ? null : blobShadow(SHADOW_RADIUS, SHADOW_FADES_AT);
        scene.add(mesh);

        if (shadow) {
            shadow.object.visible = false;
            scene.add(shadow.object);
        }

        return { mesh, shadow, at: new THREE.Vector3(), phase: 0, takenAt: null };
    });

    /** The hunt's own time (s), from when it started. */
    let time = 0;
    /** When the hats were put out (performance.now()): null before. */
    let startedAt: number | null = null;
    /** The clock at the last hat (ms): null while you're still at it. */
    let finishedMs: number | null = null;
    let found = 0;
    /** Asked for: the hats go out on the next frame the phone knows where it is. */
    let isToPlace = true;
    let isDisposed = false;

    const elapsedMs = (): number =>
        finishedMs ??
        (startedAt === null ? 0 : Math.round(performance.now() - startedAt));

    /** Puts the hats round where the camera is now, starting from where it looks. */
    const placeHats = (): void => {
        const random = unseededRandom;
        const from = camera.position;
        const looking = new THREE.Euler().setFromQuaternion(
            camera.quaternion,
            'YXZ',
        ).y;
        const ground = floor ?? from.y - EYES;
        const { near, far } = isXr ? XR_DISTANCE : CAMERA_DISTANCE;
        const heights = shuffled(HEIGHTS, random);
        const turn = random() * Math.PI * 2;

        hats.forEach((hat, i) => {
            const angle =
                looking +
                turn +
                (i / hats.length) * Math.PI * 2 +
                (random() - 0.5) * ANGLE_JITTER;
            const distance = near + random() * (far - near);
            const [low, high] = heights[i] ?? [0, 0];
            // Away from you along `angle`, as the camera looks along -z.
            hat.at.set(
                from.x - Math.sin(angle) * distance,
                ground + low + random() * (high - low),
                from.z - Math.cos(angle) * distance,
            );
            hat.phase = random() * Math.PI * 2;
            hat.takenAt = null;
            hat.mesh.visible = true;
            hat.mesh.rotation.y = random() * Math.PI * 2;
            hat.mesh.scale.setScalar(CM * HAT_SCALE);
            hat.mesh.position.copy(hat.at);
        });

        found = 0;
        finishedMs = null;
        startedAt = performance.now();
    };

    /** Takes the hat nearest along `ray`, if it points at one still out. */
    const take = (ray: THREE.Ray): void => {
        if (startedAt === null || finishedMs !== null) {
            return;
        }

        sounds.wake();
        let target: Hat | null = null;
        let nearest = Infinity;
        const middle = new THREE.Vector3();

        for (const hat of hats) {
            if (hat.takenAt !== null) {
                continue;
            }

            middle.copy(hat.mesh.position);
            middle.y += HIT_LIFT;

            if (ray.distanceSqToPoint(middle) > HIT_RADIUS ** 2) {
                continue;
            }

            const along = middle.sub(ray.origin).dot(ray.direction);

            if (along > 0 && along < nearest) {
                target = hat;
                nearest = along;
            }
        }

        if (!target) {
            return;
        }

        target.takenAt = time;
        found++;
        const isLast = found === hats.length;

        if (isLast) {
            finishedMs = elapsedMs();
        }

        sounds.play(isLast ? 'allHatsFound' : 'hatFound', {
            pitch: 2 ** ((found - 1) / 12),
        });
        navigator.vibrate?.(isLast ? [40, 60, 80] : 30);
        events.onHatFound(found, hats.length, elapsedMs());
    };

    // Taps. In AR, the browser says where the finger points into the room;
    // a tap on a button over it isn't one (see `beforexrselect` in the
    // component). On the camera, a tap is where the finger lifts, and a
    // swipe turns the view.
    const ray = new THREE.Ray();
    const pose = new THREE.Matrix4();
    const onSelect = (event: XRInputSourceEvent): void => {
        const space = renderer.xr.getReferenceSpace();
        const target = space
            ? event.frame.getPose(event.inputSource.targetRaySpace, space)
            : null;

        if (!target) {
            return;
        }

        pose.fromArray(target.transform.matrix);
        ray.origin.setFromMatrixPosition(pose);
        ray.direction.set(0, 0, -1).transformDirection(pose);
        take(ray);
    };
    const onSessionEnd = (): void => {
        if (!isDisposed) {
            events.onEnded();
        }
    };

    if (source.mode === 'xr') {
        source.session.addEventListener('select', onSelect);
        source.session.addEventListener('end', onSessionEnd);
    }

    // The motion sensor, on the camera alone: how the phone is held, as
    // three.js's old DeviceOrientationControls had it, turned so that you
    // start out looking along -z. Swiping turns you round on top of that,
    // and up and down too while there's no sensor to.
    const sensed = new THREE.Quaternion();
    let hasSensed = false;
    let startHeading: number | null = null;
    let swipeYaw = 0;
    let swipePitch = 0;
    const toScreen = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
    const screenTurn = new THREE.Quaternion();
    const z = new THREE.Vector3(0, 0, 1);
    const held = new THREE.Euler();
    const onOrientation = (event: DeviceOrientationEvent): void => {
        if (event.alpha === null || event.beta === null || event.gamma === null) {
            return;
        }

        const toRadians = THREE.MathUtils.DEG2RAD;
        const screenAngle =
            (screen.orientation?.angle ??
                (window as { orientation?: number }).orientation ??
                0) * toRadians;
        held.set(
            event.beta * toRadians,
            event.alpha * toRadians,
            -event.gamma * toRadians,
            'YXZ',
        );
        sensed
            .setFromEuler(held)
            .multiply(toScreen)
            .multiply(screenTurn.setFromAxisAngle(z, -screenAngle));

        if (startHeading === null) {
            startHeading = new THREE.Euler().setFromQuaternion(sensed, 'YXZ').y;
        }

        hasSensed = true;
    };
    const looking = new THREE.Quaternion();
    const headingTurn = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    /** Where the view should look now: the sensor's, and the swipes'. */
    const lookingNow = (): THREE.Quaternion => {
        if (hasSensed) {
            return looking.copy(sensed).premultiply(
                headingTurn.setFromAxisAngle(
                    yAxis,
                    swipeYaw - (startHeading ?? 0),
                ),
            );
        }

        return looking.setFromEuler(held.set(swipePitch, swipeYaw, 0, 'YXZ'));
    };

    let swipe: { id: number; x: number; y: number; moved: number } | null = null;
    const onPointerDown = (event: PointerEvent): void => {
        if (!event.isPrimary) {
            return;
        }

        // Should the camera not have started playing by itself, a tap does.
        void video?.play().catch(() => {});
        sounds.wake();
        swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 };
    };
    const onPointerMove = (event: PointerEvent): void => {
        if (!swipe || event.pointerId !== swipe.id) {
            return;
        }

        const dx = event.clientX - swipe.x;
        const dy = event.clientY - swipe.y;
        swipe.x = event.clientX;
        swipe.y = event.clientY;
        swipe.moved += Math.hypot(dx, dy);

        if (swipe.moved > TAP_SLOP) {
            swipeYaw += dx * SWIPE_TURN;
            swipePitch = THREE.MathUtils.clamp(
                swipePitch + dy * SWIPE_TURN,
                -Math.PI / 2,
                Math.PI / 2,
            );
        }
    };
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerUp = (event: PointerEvent): void => {
        if (!swipe || event.pointerId !== swipe.id) {
            return;
        }

        const wasTap = swipe.moved <= TAP_SLOP;
        swipe = null;

        if (!wasTap) {
            return;
        }

        const box = renderer.domElement.getBoundingClientRect();
        pointer.set(
            ((event.clientX - box.left) / box.width) * 2 - 1,
            -((event.clientY - box.top) / box.height) * 2 + 1,
        );
        raycaster.setFromCamera(pointer, camera);
        take(raycaster.ray);
    };
    const onPointerCancel = (): void => {
        swipe = null;
    };

    if (!isXr) {
        window.addEventListener('deviceorientation', onOrientation);
        const canvas = renderer.domElement;
        canvas.addEventListener('pointerdown', onPointerDown);
        canvas.addEventListener('pointermove', onPointerMove);
        canvas.addEventListener('pointerup', onPointerUp);
        canvas.addEventListener('pointercancel', onPointerCancel);
    }

    // On the camera alone, the view is as wide as the part of the camera's
    // picture on the screen: the picture fills it, cut off at the sides or
    // the top and bottom.
    const fit = (): void => {
        if (renderer.xr.isPresenting) {
            return;
        }

        const width = container.clientWidth || window.innerWidth;
        const height = container.clientHeight || window.innerHeight;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;

        const videoWidth = video?.videoWidth ?? 0;
        const videoHeight = video?.videoHeight ?? 0;

        if (videoWidth && videoHeight) {
            const halfLong = THREE.MathUtils.degToRad(CAMERA_LONG_FOV / 2);
            const videoAspect = videoWidth / videoHeight;
            // Half the height the camera sees, at 1 m off.
            const halfTall =
                videoAspect >= 1
                    ? Math.tan(halfLong) / videoAspect
                    : Math.tan(halfLong);
            const fills = Math.max(width / videoWidth, height / videoHeight);
            const shown = height / (videoHeight * fills);
            camera.fov = THREE.MathUtils.radToDeg(
                2 * Math.atan(halfTall * shown),
            );
        }

        camera.updateProjectionMatrix();
    };
    fit();
    const resizing = new ResizeObserver(fit);
    resizing.observe(container);
    video?.addEventListener('loadedmetadata', fit);
    video?.addEventListener('resize', fit);

    // The arrow to the next hat, while there's none on the screen: the one
    // you'd have to turn least to see.
    const seen = new THREE.Vector3();
    const nearest = new THREE.Vector3();
    const onScreen = new THREE.Vector3();
    let isGuideShown = false;
    const showGuide = (shown: boolean): void => {
        if (shown !== isGuideShown) {
            isGuideShown = shown;
            guide.hidden = !shown;
        }
    };
    showGuide(false);
    const steer = (eyes: THREE.Camera): void => {
        if (startedAt === null || finishedMs !== null) {
            showGuide(false);

            return;
        }

        let nearestAngle = Infinity;

        for (const hat of hats) {
            if (hat.takenAt !== null) {
                continue;
            }

            seen.copy(hat.mesh.position).applyMatrix4(eyes.matrixWorldInverse);
            onScreen.copy(seen).applyMatrix4(eyes.projectionMatrix);

            // In front of you, along -z, and not right at the edge.
            if (
                seen.z < 0 &&
                Math.abs(onScreen.x) < IN_VIEW &&
                Math.abs(onScreen.y) < IN_VIEW
            ) {
                showGuide(false);

                return;
            }

            // How far off straight ahead it is.
            const angle = Math.atan2(Math.hypot(seen.x, seen.y), -seen.z);

            if (angle < nearestAngle) {
                nearestAngle = angle;
                nearest.copy(seen);
            }
        }

        if (nearestAngle === Infinity) {
            showGuide(false);

            return;
        }

        // Which way to turn, on the screen: right is 0, up a quarter turn.
        const towards =
            Math.hypot(nearest.x, nearest.y) < 1e-3
                ? 0
                : Math.atan2(nearest.y, nearest.x);
        guide.style.left = `${50 + Math.cos(towards) * 38}%`;
        guide.style.top = `${50 - Math.sin(towards) * 38}%`;
        guide.style.transform = `translate(-50%, -50%) rotate(${-towards}rad)`;
        showGuide(true);
    };

    const clock = new THREE.Timer();
    let waitedForSensor = 0;

    renderer.setAnimationLoop((now, frame) => {
        clock.update(now);
        const seconds = Math.min(clock.getDelta(), 0.1);
        time += seconds;
        let eyes: THREE.Camera = camera;

        if (renderer.xr.isPresenting) {
            // Where the phone is this frame, not the last.
            renderer.xr.updateCamera(camera);
            eyes = renderer.xr.getCamera();

            if (isToPlace && frame) {
                isToPlace = false;
                placeHats();
            }
        } else {
            camera.quaternion.slerp(
                lookingNow(),
                1 - Math.exp(-MOTION_SMOOTHING * seconds),
            );
            camera.updateMatrixWorld();
            waitedForSensor += seconds;

            // Round where you look, once the sensor says where that is (or
            // has said nothing for a while, and won't).
            if (isToPlace && (hasSensed || waitedForSensor > 0.8)) {
                isToPlace = false;

                if (!hasSensed) {
                    events.onSwipeToLook();
                }

                camera.quaternion.copy(lookingNow());
                camera.updateMatrixWorld();
                placeHats();
            }
        }

        for (const hat of hats) {
            if (!hat.mesh.visible) {
                continue;
            }

            const bob = BOB * (1 + Math.sin(time * BOB_SPEED + hat.phase));
            hat.mesh.position.set(hat.at.x, hat.at.y + bob, hat.at.z);
            hat.mesh.rotation.y += SPIN * seconds;

            if (hat.takenAt !== null) {
                const taken = (time - hat.takenAt) / TAKEN_FOR;
                const size =
                    taken < 0.35 ? 1 + taken * 1.6 : 1.56 * (1 - (taken - 0.35) / 0.65);
                hat.mesh.scale.setScalar(CM * HAT_SCALE * Math.max(size, 0));
                hat.mesh.rotation.y += SPIN * 6 * seconds;
                hat.mesh.visible = taken < 1;
            }

            if (hat.shadow && floor !== null) {
                hat.shadow.fall(
                    hat.at.x,
                    floor,
                    hat.at.z,
                    hat.mesh.visible && hat.takenAt === null
                        ? hat.at.y + bob - floor
                        : Infinity,
                );
            }
        }

        steer(eyes);
        renderer.render(scene, camera);
    });

    return {
        elapsedMs,
        restart: () => {
            isToPlace = true;
            startedAt = null;
            finishedMs = null;
            hats.forEach((hat) => {
                hat.mesh.visible = false;
            });
        },
        dispose: () => {
            if (isDisposed) {
                return;
            }

            isDisposed = true;
            renderer.setAnimationLoop(null);
            resizing.disconnect();
            window.removeEventListener('deviceorientation', onOrientation);

            if (source.mode === 'xr') {
                source.session.removeEventListener('select', onSelect);
                source.session.removeEventListener('end', onSessionEnd);
            }

            endAr(source);
            video?.remove();
            renderer.domElement.remove();
            geometry.dispose();
            material.dispose();
            hats.forEach(({ shadow }) => {
                if (shadow) {
                    shadow.object.geometry.dispose();
                    (shadow.object.material as THREE.Material).dispose();
                }
            });
            renderer.dispose();
            sounds.dispose();
            showGuide(false);
        },
    };
}

/** A copy of `items` in a random order. */
function shuffled<T>(items: T[], random: () => number): T[] {
    const copy = [...items];

    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }

    return copy;
}
