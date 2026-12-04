import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cryptoRandom } from '@/lib/tamper-guard';
import { blobShadow } from './blob-shadow';
import { isInTheWay, reachOf } from './pick-up';
import type { Area } from './scatter';
import { ball, part, post } from './toys';

/**
 * Elf hats to find, hidden round the office: one always in the secret room
 * behind the phone booth, the rest picked anew each game from more than two
 * dozen hiding places, no two close together, some of them under a desk or a
 * table, where you have to crouch to see them. You take one by clicking it,
 * from close enough and with nothing in the way: walking into it isn't
 * enough.
 */

const CM = 0.01;

/**
 * A hiding place on the plan (cm): where, how high it stands, and whether
 * it's under something you have to crouch to see under.
 */
type Spot = { x: number; y: number; elevation: number; isUnderneath?: true };

/** In the room behind the curtains, by the tree: only through the passage. */
const SECRET_ROOM_SPOT: Spot = { x: 1840, y: -240, elevation: 0 };

/** Where the other hats may be, of which a few are picked each game. */
const HIDING_PLACES: Spot[] = [
    // On top of the canteen fridge.
    { x: 775, y: 430, elevation: 200 },
    // On the little side table by the lounge's chaise longue.
    { x: 3255, y: 418, elevation: 50 },
    // On the storeroom floor, in its far corner.
    { x: 2090, y: -455, elevation: 0 },
    // On a moving box in the canteen.
    { x: 500, y: 30, elevation: 32 },
    // In a corner of the closed office.
    { x: -30, y: 340, elevation: 0 },
    // On the lounge bar, between the stools.
    { x: 3240, y: -67, elevation: 110 },
    // On the windowsill by the green armchairs, against the glass.
    { x: -378, y: 70, elevation: 85 },
    // On a bar stool at the canteen's window bar.
    { x: 32, y: 470, elevation: 66 },
    // On the grill on the canteen's kitchen counter.
    { x: 780, y: 285, elevation: 103 },
    // On the lid of the bin by the phone booth.
    { x: 1376.5, y: -351.5, elevation: 68 },
    // On the bin by the washbasins in the toilets.
    { x: 862.5, y: 59, elevation: 70 },
    // On the other end of the closed office's windowsill.
    { x: -378, y: 378, elevation: 85 },
    // On a wall shelf in the open office by the felt wall.
    { x: 1745, y: 585, elevation: 98 },
    // On the lounge sofa, between the cushions.
    { x: 3110, y: 540, elevation: 45 },
    // Hung on one of the coat pegs by the phone booth.
    { x: 1383, y: -250, elevation: 150 },
    // On top of the fire hose reel, under the fire alarm panel.
    { x: 1959, y: -150, elevation: 98 },
    // On the dart mat in the lounge, at the throwing line.
    { x: 2780, y: -45, elevation: 1 },
    // In the armchair in the lounge.
    { x: 3089, y: 345, elevation: 36 },
    // In one of the green armchairs on the vintage rug.
    { x: -55, y: 245, elevation: 36 },
    // On the canteen's other dining table, the one without the flowers:
    // the one with them has a hat under it.
    { x: 530, y: 500, elevation: 75 },
    // On the end of the table in the second meeting room, away from its TV.
    { x: 2275, y: 367, elevation: 74 },
    // On a chair at the far end of the first meeting room's table.
    { x: 2579, y: -440, elevation: 47 },
    // On a desk in the open office, behind its acoustic screen: only seen
    // from the window side.
    { x: 1080, y: -355, elevation: 75 },
    // On the corner of a desk by the felt wall.
    { x: 1760, y: 380, elevation: 75 },
    // On the floor at the foot of the planter by the phone booth.
    { x: 1137, y: -190, elevation: 0 },
    // On the end of the canteen's long bench, by the kitchen.
    { x: 615, y: 555, elevation: 48 },
    // On the floor under a window, between two clusters of desks.
    { x: 650, y: -470, elevation: 0 },
    // On a bar stool at the lounge's long bar.
    { x: 3604, y: 180, elevation: 75 },
    // Under a pair of desks in the open office, where they meet under the
    // acoustic screen.
    { x: 280, y: -297, elevation: 0, isUnderneath: true },
    { x: 835, y: -297, elevation: 0, isUnderneath: true },
    { x: 2654, y: 407, elevation: 0, isUnderneath: true },
    { x: 3134, y: -309, elevation: 0, isUnderneath: true },
    // Under the desks in the closed office.
    { x: -160, y: 506, elevation: 0, isUnderneath: true },
    // Under the canteen's dining table with the flowers on it.
    { x: 230, y: 505, elevation: 0, isUnderneath: true },
    // Under more pairs of desks: in the lounge's corner, by the felt wall
    // and in the open office's west end.
    { x: 3398, y: -309, elevation: 0, isUnderneath: true },
    { x: 1511, y: 321, elevation: 0, isUnderneath: true },
    { x: -67, y: -297, elevation: 0, isUnderneath: true },
    // On top of a monitor in the open office.
    { x: 1015, y: -285, elevation: 121 },
    // On a chair at the near end of the first meeting room's table.
    { x: 2245, y: -280, elevation: 47 },
    // On the end of the canteen's orange corner sofa.
    { x: 225, y: 340, elevation: 42 },
    // On the far end of the lounge's long bar.
    { x: 3667, y: 560, elevation: 111 },
];

/** How many hats there are: the secret room's and this many more. */
export const ELF_HATS = 8;
/** How big a hat is, of the 30 cm tall model: small enough to overlook. */
const HAT_SCALE = 0.6;
/**
 * What you have to click: a ball this big (m) round the middle of the hat,
 * this high above its foot, a little bigger than the hat itself.
 */
const HIT_RADIUS = 0.14;
const HIT_LIFT = 0.09;
/** The first time you come this close (m) to a hat, you're told to click it. */
const NEAR_A_HAT = 1.5;
/**
 * No two hats are picked closer together than this (cm), so they're spread
 * round the office rather than two found at once. Picked at random, there's
 * always room for them all up to 6 m apart.
 */
const HATS_APART = 500;
/** Kept free of presents and toys round each hiding place (cm). */
const CLEARANCE = 30;
/** How fast a hat turns (radians a second), and how far it bobs (cm). */
const SPIN = 0.8;
const BOB = 2;
const BOB_SPEED = 2;
/** The soft shadow a hat throws on what it stands on: this wide round (m). */
const SHADOW_RADIUS = 0.08;
const SHADOW_FADES_AT = 0.3;

const FELT = 0x1d6b3a;
const BAND = 0xc0182a;
const BELL = 0xd4a531;

export type ElfHats = {
    object: THREE.Object3D;
    /**
     * Turns the hats; says so the first time you're close to one (x, z in
     * metres), so you know to click it, and the first time to one under
     * something, so you know to crouch.
     */
    update: (
        player: THREE.Vector2,
        seconds: number,
    ) => 'nearHat' | 'nearHatUnderneath' | null;
    /**
     * Where (m) the nearest hat still to find is, from `player` (x, z): null
     * once you have them all. The same vector every time, so read it before
     * asking again.
     */
    nearest: (player: THREE.Vector2) => THREE.Vector3 | null;
    /**
     * Takes the hat the `raycaster` (from your eyes) points at, if it's
     * within reach and nothing in the `scene` is in the way; says how many
     * you have then.
     */
    click: (raycaster: THREE.Raycaster, scene: THREE.Object3D) => number | null;
};

/** What to keep the presents and toys away from: every hiding place. */
export function elfHatsKeepClear(): Area[] {
    return [SECRET_ROOM_SPOT, ...HIDING_PLACES].map(({ x, y }) => ({
        x,
        y,
        halfWidth: CLEARANCE,
        halfDepth: CLEARANCE,
        cos: 1,
        sin: 0,
    }));
}

/**
 * A random number from 0 up to 1, from the browser's crypto: where the hats
 * (and the phone) go each game. Taken as the page loaded (see
 * `tamper-guard.ts`), so a script that swaps `Math.random` or
 * `crypto.getRandomValues` for one it seeded can't fix where they'll be and
 * learn the route in advance. `Math.random` only without crypto.
 */
export const unseededRandom: () => number = cryptoRandom ?? Math.random;

/** The hats for one game, in the secret room and picked hiding places. */
export function buildElfHats(random: () => number = unseededRandom): ElfHats {
    const object = new THREE.Group();
    const geometry = elfHat();
    const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.75,
    });
    const spots = spreadOut(
        [SECRET_ROOM_SPOT],
        shuffled(HIDING_PLACES, random),
    );
    const hats = spots.map((spot) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.scale.setScalar(CM * HAT_SCALE);
        mesh.position.set(spot.x * CM, spot.elevation * CM, spot.y * CM);
        mesh.rotation.y = random() * Math.PI * 2;
        // Its shadow stays on the surface as it bobs, so it doesn't turn
        // or bob with it.
        const shadow = blobShadow(SHADOW_RADIUS, SHADOW_FADES_AT);
        object.add(mesh, shadow.object);

        return {
            spot,
            mesh,
            shadow,
            phase: random() * Math.PI * 2,
            /** How high it bobs now, in centimetres over its spot. */
            bob: 0,
            /**
             * Taken: kept here, not read off the mesh, which a script that
             * got hold of the scene could show again to take it twice.
             */
            isFound: false,
        };
    });
    let found = 0;
    let time = 0;
    let wasNear = false;
    let wasNearUnderneath = false;
    const middle = new THREE.Vector3();
    const nearestAt = new THREE.Vector3();

    return {
        object,
        update: (player, seconds) => {
            let isNear = false;
            let isNearUnderneath = false;
            time += seconds;

            for (const hat of hats) {
                if (hat.isFound) {
                    continue;
                }

                const isNearThis =
                    Math.hypot(
                        player.x - hat.spot.x * CM,
                        player.y - hat.spot.y * CM,
                    ) < NEAR_A_HAT;
                isNear ||= isNearThis;
                isNearUnderneath ||= isNearThis && !!hat.spot.isUnderneath;
                hat.mesh.rotation.y += SPIN * seconds;
                const bob = BOB * (1 + Math.sin(time * BOB_SPEED + hat.phase));
                hat.bob = bob;
                hat.mesh.position.y = (hat.spot.elevation + bob) * CM;
                hat.shadow.fall(
                    hat.spot.x * CM,
                    hat.spot.elevation * CM,
                    hat.spot.y * CM,
                    bob * CM,
                );
            }

            // Telling you to crouch tells you to click it too.
            if (isNearUnderneath && !wasNearUnderneath) {
                wasNearUnderneath = true;
                wasNear = true;

                return 'nearHatUnderneath';
            }

            if (isNear && !wasNear) {
                wasNear = true;

                return 'nearHat';
            }

            return null;
        },
        nearest: (player) => {
            // Asked every frame: one look along the hats, nothing made anew.
            let nearest: (typeof hats)[number] | null = null;
            let nearestDistance = Infinity;

            for (const hat of hats) {
                if (hat.isFound) {
                    continue;
                }

                const distance = Math.hypot(
                    player.x - hat.spot.x * CM,
                    player.y - hat.spot.y * CM,
                );

                if (distance < nearestDistance) {
                    nearest = hat;
                    nearestDistance = distance;
                }
            }

            return nearest ? nearest.mesh.getWorldPosition(nearestAt) : null;
        },
        click: (raycaster, scene) => {
            let target: {
                hat: (typeof hats)[number];
                distance: number;
            } | null = null;

            for (const hat of hats) {
                if (hat.isFound) {
                    continue;
                }

                // Where the hat is, worked out from its spot, not read off
                // the mesh: a mesh moved in front of you isn't a hat found.
                middle.set(
                    hat.spot.x * CM,
                    (hat.spot.elevation + hat.bob) * CM + HIT_LIFT,
                    hat.spot.y * CM,
                );
                const distance = reachOf(raycaster, middle, HIT_RADIUS);

                if (
                    distance !== null &&
                    (!target || distance < target.distance)
                ) {
                    target = { hat, distance };
                }
            }

            if (
                !target ||
                isInTheWay(raycaster, scene, object, target.distance)
            ) {
                return null;
            }

            // Hidden, not taken out of the scene: the scene's cleanup only
            // frees what's still in it.
            target.hat.isFound = true;
            target.hat.mesh.visible = false;
            target.hat.shadow.object.visible = false;
            found++;

            return found;
        },
    };
}

/**
 * A green felt elf hat with a red band, its tip flopping over to one side
 * with a golden bell on the end, about 30 cm tall, standing on y = 0. Also
 * the hats of the hunt in your own room (`ar-hunt`).
 */
export function elfHat(): THREE.BufferGeometry {
    const bend = -0.9;
    const tipLength = 14;
    const tipBase = new THREE.Vector3(0, 20, 0);
    // The tip's own middle, turned about its base so it leans over.
    const tipMiddle = new THREE.Vector3(0, tipLength / 2, 0)
        .applyAxisAngle(new THREE.Vector3(0, 0, 1), bend)
        .add(tipBase);
    const tipEnd = new THREE.Vector3(0, tipLength, 0)
        .applyAxisAngle(new THREE.Vector3(0, 0, 1), bend)
        .add(tipBase);

    return mergeGeometries([
        post(9.5, 4, BAND, [0, 0, 0]),
        post(8.5, 16, FELT, [0, 4, 0], 4.5),
        ball(4.5, FELT, tipBase.toArray()),
        part(
            new THREE.CylinderGeometry(0.8, 4.5, tipLength, 12)
                .rotateZ(bend)
                .translate(tipMiddle.x, tipMiddle.y, tipMiddle.z),
            FELT,
        ),
        ball(2, BELL, tipEnd.toArray()),
    ]);
}

/**
 * `picked` and, in turn, each of the `others` that's `HATS_APART` from all
 * of those, until there are `ELF_HATS`. Should the hiding places ever be too
 * close for that, the rest are those furthest from the ones picked.
 */
function spreadOut(picked: Spot[], others: Spot[]): Spot[] {
    const apartFrom = (spot: Spot, spots: Spot[]): number =>
        Math.min(
            ...spots.map((other) =>
                Math.hypot(spot.x - other.x, spot.y - other.y),
            ),
        );
    const spots = [...picked];

    for (const spot of others) {
        if (spots.length < ELF_HATS && apartFrom(spot, spots) >= HATS_APART) {
            spots.push(spot);
        }
    }

    while (spots.length < ELF_HATS) {
        const left = others.filter((spot) => !spots.includes(spot));
        spots.push(
            left.reduce((best, spot) =>
                apartFrom(spot, spots) > apartFrom(best, spots) ? spot : best,
            ),
        );
    }

    return spots;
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
