import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ball, box, part, post } from './toys';

/**
 * An old rotary phone in red bakelite, as out of place in this office as can
 * be, and the little wooden table it belongs on. Each stands on y = 0 facing
 * +z, in centimetres.
 */

const BAKELITE = 0x9e1b22;
const DIAL = 0xefe6cf;
const FINGER_HOLE = 0x231a17;
const LABEL = 0xf7f3ea;
const CHROME = 0xc8c8c8;
const WOOD = 0x6b4428;

/** Where the handset rests on its cradle, over the body's back half. */
const CRADLE_Z = -4;
/** The dial: its size, and how far it leans back from upright (radians). */
const DIAL_RADIUS = 6.5;
const DIAL_LEAN = 0.93;
const FINGER_HOLES = 10;

/** The phone's table: its top's size and height, and its legs' thickness. */
export const PHONE_TABLE_SIZE = 32;
export const PHONE_TABLE_HEIGHT = 75;
const TABLE_TOP = 3;
const TABLE_LEG = 1.6;

export type Phone = {
    object: THREE.Group;
    /** The handset, on its own so it can rattle on its cradle as it rings. */
    handset: THREE.Mesh;
};

/** The phone, about 24 cm wide and 15 cm high. */
export function buildPhone(): Phone {
    const material = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.3,
    });
    const body = new THREE.Mesh(
        mergeGeometries([
            box([20, 1.5, 22], BAKELITE, [0, 0.75, 0]),
            box([19, 5, 21], BAKELITE, [0, 4, 0]),
            ball(10, BAKELITE, [0, 5.5, -1], [0.95, 0.55, 1.05]),
            post(1, 2.6, BAKELITE, [-6, 8.7, CRADLE_Z]),
            post(1, 2.6, BAKELITE, [6, 8.7, CRADLE_Z]),
            dial(),
            coiledCord(),
        ]),
        material,
    );
    const handset = new THREE.Mesh(
        mergeGeometries([
            part(
                new THREE.CylinderGeometry(1.4, 1.4, 15, 10)
                    .rotateZ(Math.PI / 2)
                    .translate(0, 14.6, 0),
                BAKELITE,
            ),
            post(3.2, 3, BAKELITE, [-8.5, 11.3, 0], 2.2),
            post(3.2, 3, BAKELITE, [8.5, 11.3, 0], 2.2),
        ]),
        material,
    );
    handset.position.z = CRADLE_Z;

    const object = new THREE.Group();
    object.add(body, handset);

    return { object, handset };
}

/** The little table it stands on, with a shelf under its top. */
export function buildPhoneTable(): THREE.Mesh {
    const half = PHONE_TABLE_SIZE / 2 - 3;
    const legHeight = PHONE_TABLE_HEIGHT - TABLE_TOP;

    return new THREE.Mesh(
        mergeGeometries([
            box([PHONE_TABLE_SIZE, TABLE_TOP, PHONE_TABLE_SIZE], WOOD, [
                0,
                legHeight + TABLE_TOP / 2,
                0,
            ]),
            box(
                [PHONE_TABLE_SIZE - 4, 2, PHONE_TABLE_SIZE - 4],
                WOOD,
                [0, 25, 0],
            ),
            ...[
                [-half, -half],
                [-half, half],
                [half, -half],
                [half, half],
            ].map(([x, z]) => post(TABLE_LEG, legHeight, WOOD, [x, 0, z])),
        ]),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
    );
}

/**
 * The dial on the body's sloping front: a cream disc with a ring of finger
 * holes, a label in the middle and a chrome finger stop.
 */
function dial(): THREE.BufferGeometry {
    const holes = Array.from({ length: FINGER_HOLES }, (_, i) => {
        // Round from the top right, leaving the gap by the finger stop.
        const turn = -0.5 - (i / FINGER_HOLES) * Math.PI * 1.65;

        return post(0.75, 0.9, FINGER_HOLE, [
            Math.cos(turn) * (DIAL_RADIUS - 1.6),
            0,
            Math.sin(turn) * (DIAL_RADIUS - 1.6),
        ]);
    });

    return mergeGeometries([
        post(DIAL_RADIUS, 0.8, DIAL, [0, -0.4, 0]),
        ...holes,
        post(2.2, 0.6, LABEL, [0, 0.3, 0]),
        box([0.8, 1, 2.2], CHROME, [DIAL_RADIUS - 0.6, 0.5, 2.6]),
    ])
        .rotateX(DIAL_LEAN)
        .translate(0, 7.2, 6.4);
}

/**
 * The curly cord, from the handset's end down the phone's side and round to
 * its back: a thin tube coiled round a line that hangs that way.
 */
function coiledCord(): THREE.BufferGeometry {
    const line = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-10.8, 11.6, CRADLE_Z),
        new THREE.Vector3(-12.5, 6.5, CRADLE_Z - 2.5),
        new THREE.Vector3(-11.5, 1.5, CRADLE_Z - 6),
        new THREE.Vector3(-6, 1.2, CRADLE_Z - 7.5),
    ]);
    const coils = 34;
    const radius = 0.7;
    const up = new THREE.Vector3(0, 1, 0);
    const points = Array.from({ length: coils * 12 + 1 }, (_, i) => {
        const t = i / (coils * 12);
        const along = line.getTangent(t).normalize();
        const across = new THREE.Vector3().crossVectors(along, up);

        if (across.lengthSq() < 1e-6) {
            across.set(1, 0, 0);
        }

        across.normalize();
        const round = new THREE.Vector3().crossVectors(along, across);
        const turn = t * coils * Math.PI * 2;

        return line
            .getPoint(t)
            .addScaledVector(across, Math.cos(turn) * radius)
            .addScaledVector(round, Math.sin(turn) * radius);
    });

    return part(
        new THREE.TubeGeometry(
            new THREE.CatmullRomCurve3(points),
            points.length * 2,
            0.22,
            4,
        ),
        BAKELITE,
    );
}
