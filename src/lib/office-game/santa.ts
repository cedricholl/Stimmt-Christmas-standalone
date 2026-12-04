import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ball, box, part, post, santaHat } from './toys';

/**
 * You, as Santa Claus: a round, red-coated body that goes where you go, seen
 * when you look down and in mirrors. Made of simple shapes in their own
 * colours, like the toys, in centimetres, standing on y = 0, facing +z. Your
 * eyes are his: the camera sits at his head, so the head, beard, hat and
 * collar are only drawn in reflections (see MIRROR_ONLY), not in your face.
 */

const CM = 0.01;

/**
 * Where your eyes are in him (cm): this high, and this far in front of his
 * middle, just ahead of his chest, so looking down you see his coat, belly
 * and boots from above rather than the inside of his collar.
 */
const EYE_HEIGHT = 165;
const EYE_FORWARD = 24;
/** His hips and shoulders, where his legs and arms swing from (cm). */
const HIP: [number, number, number] = [10, 62, 0];
const SHOULDER: [number, number, number] = [24, 143, 0];
/** How far (cm) his widest parts, his sleeves' fur cuffs, reach from his middle. */
const REACH = 37;
/**
 * How his legs and arms swing as he walks: this far either way (radians),
 * at a stride of this many radians a metre, the full swing at this speed
 * (m/s) and a little more when running.
 */
const LEG_SWING = 0.45;
const ARM_SWING = 0.3;
const STRIDE = 4.5;
const FULL_SWING_AT = 2.2;
const MOST_SWING = 1.4;

/** A layer only mirrors see: the head, which would fill your view. */
export const MIRROR_ONLY = 1;

/**
 * His body as something that keeps out of walls (m): a circle round his
 * middle, this far behind your eyes, this wide round.
 */
export const SANTA_BODY = { behindEyes: EYE_FORWARD * CM, radius: REACH * CM };

const COAT = 0xc0182a;
const FUR = 0xf6f3ee;
const BOOTS = 0x1b1a1a;
const BELT = 0x161414;
const BUCKLE = 0xd4a531;
const SKIN = 0xf0c9a5;
const CHEEKS = 0xe8877a;
const NOSE = 0xe9a48e;
const EYES = 0x141212;

export type Santa = {
    object: THREE.Group;
    /**
     * Stands him where you are: his eyes at the camera's, facing the way it
     * looks, his legs and arms swinging at the speed (m/s) you walk. Where
     * he'd be in something, he gives way: `giveWay` (x, z, m) is how far.
     * Crouching, he squats down to `height`, a share of his full height,
     * his boots still on the floor.
     */
    follow: (
        camera: THREE.Camera,
        giveWay: THREE.Vector2,
        speed: number,
        seconds: number,
        height: number,
    ) => void;
};

export function buildSanta(): Santa {
    const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.8,
    });
    const mesh = (geometry: THREE.BufferGeometry): THREE.Mesh =>
        new THREE.Mesh(geometry, material);

    const body = new THREE.Group();
    body.add(mesh(torso()));

    const head = mesh(headGeometry());
    head.layers.set(MIRROR_ONLY);
    body.add(head);

    const limb = (
        geometry: THREE.BufferGeometry,
        [x, y, z]: [number, number, number],
    ): THREE.Group => {
        const joint = new THREE.Group();
        joint.position.set(x, y, z);
        joint.add(mesh(geometry));
        body.add(joint);

        return joint;
    };
    const legGeometry = leg();
    const legs = [-1, 1].map((side) =>
        limb(legGeometry, [side * HIP[0], HIP[1], HIP[2]]),
    );
    const arms = [-1, 1].map((side) =>
        limb(arm(side), [side * SHOULDER[0], SHOULDER[1], SHOULDER[2]]),
    );

    body.scale.setScalar(CM);

    const squash = new THREE.Group();
    squash.matrixAutoUpdate = false;
    squash.add(body);
    const santa = new THREE.Group();
    santa.add(squash);
    santa.traverse((object) => {
        // He moves with you, so any shadow drawn once would be left behind.
        object.castShadow = false;
        object.receiveShadow = false;
    });

    let stride = 0;

    return {
        object: santa,
        follow: (camera, giveWay, speed, seconds, height) => {
            const yaw = camera.rotation.y;
            // He faces +z; the camera looks along -z.
            body.rotation.y = yaw + Math.PI;
            santa.position.set(
                camera.position.x + Math.sin(yaw) * EYE_FORWARD * CM,
                camera.position.y - EYE_HEIGHT * CM * height,
                camera.position.z + Math.cos(yaw) * EYE_FORWARD * CM,
            );
            santa.scale.y = height;
            flatten(squash.matrix, giveWay);

            stride += speed * seconds * STRIDE;
            const swing =
                Math.sin(stride) * Math.min(speed / FULL_SWING_AT, MOST_SWING);
            legs.forEach((joint, i) => {
                joint.rotation.x = (i === 0 ? 1 : -1) * swing * LEG_SWING;
            });
            arms.forEach((joint, i) => {
                joint.rotation.x = (i === 0 ? -1 : 1) * swing * ARM_SWING;
            });
        },
    };
}

/**
 * Flattens him from one side, where he'd be in something: `giveWay` (x, z, m)
 * is which way and how far that side moves in. The other side stays where it
 * is, so from your eyes, above his front, he looks the same when his back is
 * against a wall.
 */
function flatten(matrix: THREE.Matrix4, giveWay: THREE.Vector2): void {
    const distance = giveWay.length();

    if (distance < 1e-4) {
        matrix.identity();

        return;
    }

    const x = giveWay.x / distance;
    const z = giveWay.y / distance;
    // How much of his width that way he loses, and his middle moves half of
    // that, so his far side stays put.
    const loses = distance / (2 * SANTA_BODY.radius);
    matrix.set(
        1 - loses * x * x,
        0,
        -loses * x * z,
        (distance / 2) * x,
        0,
        1,
        0,
        0,
        -loses * x * z,
        0,
        1 - loses * z * z,
        (distance / 2) * z,
        0,
        0,
        0,
        1,
    );
}

/**
 * His coat: a flared skirt, a round belly and a chest, white fur along the
 * hem, down the front and round the collar, and a black belt with a gold
 * buckle.
 */
function torso(): THREE.BufferGeometry {
    return mergeGeometries([
        post(27, 30, COAT, [0, 60, 0], 24),
        ball(26, COAT, [0, 103, 3], [1, 1, 0.92]),
        post(21, 30, COAT, [0, 118, 0], 18),
        ball(8.5, COAT, [-19, 141, 0]),
        ball(8.5, COAT, [19, 141, 0]),
        // White fur: the hem and down the front.
        part(
            new THREE.TorusGeometry(27, 4, 8, 28)
                .rotateX(Math.PI / 2)
                .translate(0, 61, 0),
            FUR,
        ),
        box([8, 28, 3], FUR, [0, 75, 25.8]),
        ball(26.8, FUR, [0, 103, 10.3], [0.13, 0.98, 0.67]),
        box([8, 30, 3], FUR, [0, 133, 19.3]),
        // The belt and its buckle.
        part(
            new THREE.TorusGeometry(24.5, 3, 6, 28)
                .rotateX(Math.PI / 2)
                .translate(0, 90, 0),
            BELT,
        ),
        box([13, 10, 2], BUCKLE, [0, 90, 27]),
        box([7, 5, 2.4], BELT, [0, 90, 27.2]),
    ]);
}

/**
 * His head: rosy cheeks, a white beard and moustache, and his hat; and the
 * fur collar under it, which from his eyes would only be in the way.
 */
function headGeometry(): THREE.BufferGeometry {
    return mergeGeometries([
        part(
            new THREE.TorusGeometry(15, 4.5, 8, 20)
                .rotateX(Math.PI / 2)
                .translate(0, 149, 0),
            FUR,
        ),
        ball(11, SKIN, [0, 163, 1]),
        ball(11.5, FUR, [0, 161, -3], [1.05, 0.9, 0.85]),
        ball(13, FUR, [0, 151, 6], [1, 1.25, 0.75]),
        ball(4, FUR, [-4, 158.5, 11], [1.5, 0.7, 0.8]),
        ball(4, FUR, [4, 158.5, 11], [1.5, 0.7, 0.8]),
        ball(2.3, NOSE, [0, 161.5, 11.5]),
        ball(2.6, CHEEKS, [-5.5, 162, 9.5]),
        ball(2.6, CHEEKS, [5.5, 162, 9.5]),
        ball(1.1, EYES, [-4, 166, 10]),
        ball(1.1, EYES, [4, 166, 10]),
        box([4, 1.2, 1.5], FUR, [-4, 169, 10.5]),
        box([4, 1.2, 1.5], FUR, [4, 169, 10.5]),
        // The hat, its tip drooping down his back.
        santaHat()
            .scale(1.45, 1.45, 1.45)
            .rotateY(Math.PI / 2)
            .translate(0, 168, -1),
    ]);
}

/** A leg, hanging from the hip: a red trouser leg tucked into a black boot. */
function leg(): THREE.BufferGeometry {
    return mergeGeometries([
        post(8.5, 45, COAT, [0, -45, 0], 9.5),
        post(9, 22, BOOTS, [0, -62, 0], 9.5),
        ball(8, BOOTS, [0, -57, 7], [1, 0.7, 1.6]),
    ]);
}

/** An arm, hanging from the shoulder: a red sleeve, a fur cuff, a glove. */
function arm(side: number): THREE.BufferGeometry {
    return mergeGeometries([
        post(6, 50, COAT, [0, -50, 0], 7.5),
        part(
            new THREE.TorusGeometry(6.5, 2.5, 6, 16)
                .rotateX(Math.PI / 2)
                .translate(0, -50, 0),
            FUR,
        ),
        ball(6, FUR, [0, -58, 0], [1, 1.2, 1]),
    ]).rotateZ(side * 0.06);
}
