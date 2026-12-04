import * as THREE from 'three';
import type { Rect } from './roombeek';

/**
 * A glass stairwell: see-through panes in a grid of thin frames round a
 * stair at one end that switches back on a landing at every half floor, and
 * a floor on every level through the rest, lit by strip lights underneath.
 * Nothing in it is a real light. Built along its long side and turned to
 * fit; in metres, standing on the street.
 */

const FLOOR = 3.3;
/** How far apart (m) the frames between the panes stand. */
const PANE_WIDTH = 1.2;
const FRAME_SIZE = 0.07;
/** How deep (m) a landing is, and the steps in each half-floor flight. */
const LANDING = 1.5;
const STEPS = 10;
/** How long (m) a step is, and how wide the stair is, both flights. */
const STEP_RUN = 0.3;
const STAIR_WIDTH = 3;
const STEP_THICKNESS = 0.18;
/** Kept clear (m) between the stair and the glass. */
const GAP = 0.15;

/**
 * The glass stands this far (m) in from the stairwell's edges, the ground
 * and the roof: where a neighbour's wall is built right against it, the two
 * would otherwise flicker through each other.
 */
const GLASS_INSET = 0.02;

const GLASS_COLOR = 0x8fb8c0;
const GLASS_OPACITY = 0.22;
const FRAME_COLOR = 0xd5dbe0;
const CONCRETE_COLOR = 0x9aa1a8;
const STRIP_LIGHT_COLOR = 0xe2efff;
const ROOF_COLOR = 0xc3ccd9;

/** A box given as its centre and its size, in metres. */
type Box = [number, number, number, number, number, number];

export function buildStairwell(rect: Rect, floors: number): THREE.Group {
    const width = rect.right - rect.left;
    const depth = rect.bottom - rect.top;
    const isAlongX = width >= depth;
    const length = Math.max(width, depth);
    const breadth = Math.min(width, depth);
    const height = floors * FLOOR;

    const stairwell = new THREE.Group();
    stairwell.add(
        glass(length, height, breadth),
        frames(length, height, breadth),
        ...stairs(length, breadth, floors),
        roof(length, height, breadth),
    );
    stairwell.position.set(
        (rect.left + rect.right) / 2,
        0,
        (rect.top + rect.bottom) / 2,
    );
    stairwell.rotation.y = isAlongX ? 0 : Math.PI / 2;

    return stairwell;
}

/** The glass all round, faintly tinted, seen from inside and out. */
function glass(length: number, height: number, breadth: number): THREE.Mesh {
    return new THREE.Mesh(
        new THREE.BoxGeometry(
            length - 2 * GLASS_INSET,
            height - 2 * GLASS_INSET,
            breadth - 2 * GLASS_INSET,
        ).translate(0, height / 2, 0),
        new THREE.MeshLambertMaterial({
            color: GLASS_COLOR,
            transparent: true,
            opacity: GLASS_OPACITY,
            depthWrite: false,
            side: THREE.DoubleSide,
        }),
    );
}

/** Upright frames between the panes, and a frame round every floor. */
function frames(
    length: number,
    height: number,
    breadth: number,
): THREE.InstancedMesh {
    const boxes: Box[] = [];

    for (const [span, across, isLong] of [
        [length, breadth, true],
        [breadth, length, false],
    ] as const) {
        const count = Math.ceil(span / PANE_WIDTH);

        for (let i = 0; i <= count; i++) {
            const along = -span / 2 + (span * i) / count;

            for (const side of [-1, 1]) {
                const [x, z] = isLong
                    ? [along, (side * across) / 2]
                    : [(side * across) / 2, along];
                boxes.push([x, height / 2, z, FRAME_SIZE, height, FRAME_SIZE]);
            }
        }
    }

    for (let level = 0; level <= height / FLOOR + 0.01; level++) {
        const y = Math.min(level * FLOOR, height - FRAME_SIZE / 2);

        for (const side of [-1, 1]) {
            boxes.push([
                0,
                y,
                (side * breadth) / 2,
                length,
                FRAME_SIZE,
                FRAME_SIZE,
            ]);
            boxes.push([
                (side * length) / 2,
                y,
                0,
                FRAME_SIZE,
                FRAME_SIZE,
                breadth,
            ]);
        }
    }

    return boxMesh(
        boxes,
        new THREE.MeshLambertMaterial({ color: FRAME_COLOR }),
    );
}

/**
 * The stair at the west end, against the north glass: from a landing up a
 * flight along one side to a landing further on, and back along the other
 * side to the next floor. Past it, and beside it, a floor on every level;
 * strip lights under the landings and the floors.
 */
function stairs(
    length: number,
    breadth: number,
    floors: number,
): THREE.InstancedMesh[] {
    const concrete: Box[] = [];
    const lights: Box[] = [];
    const flight = Math.min(STEPS * STEP_RUN, length - 2 * GAP - 2 * LANDING);
    const run = flight / STEPS;
    const rise = FLOOR / 2 / STEPS;
    const stairWidth = Math.min(STAIR_WIDTH, breadth - 2 * GAP);
    const laneWidth = stairWidth / 2 - 0.05;
    const west = -length / 2 + GAP;
    const east = length / 2 - GAP;
    const north = -breadth / 2 + GAP;
    const south = breadth / 2 - GAP;
    const stairEnd = west + 2 * LANDING + flight;
    const stairMiddle = north + stairWidth / 2;
    const flightMiddle = west + LANDING + flight / 2;

    for (let floor = 0; floor < floors; floor++) {
        for (const half of [0, 1]) {
            const base = floor * FLOOR + (half * FLOOR) / 2;
            // Away from the floor landing, then back on the other side.
            const direction = half === 0 ? 1 : -1;
            const lane =
                stairMiddle + (half === 0 ? -1 : 1) * (laneWidth / 2 + 0.05);

            for (let step = 0; step < STEPS; step++) {
                const along =
                    flightMiddle +
                    direction * (-flight / 2 + run * (step + 0.5));
                const top = base + rise * (step + 1);
                concrete.push([
                    along,
                    top - STEP_THICKNESS / 2,
                    lane,
                    run + 0.02,
                    STEP_THICKNESS,
                    laneWidth,
                ]);
            }

            const landingTop = base + FLOOR / 2;
            const landing =
                half === 0 ? stairEnd - LANDING / 2 : west + LANDING / 2;
            concrete.push([
                landing,
                landingTop - 0.1,
                stairMiddle,
                LANDING,
                0.2,
                stairWidth,
            ]);
            lights.push([
                landing,
                landingTop - 0.22,
                stairMiddle,
                LANDING * 0.7,
                0.04,
                0.2,
            ]);
        }
    }

    for (let level = 1; level < floors; level++) {
        const y = level * FLOOR;
        const beside = south - (north + stairWidth);

        if (east - stairEnd > 0.3) {
            const middle = (stairEnd + east) / 2;
            concrete.push([
                middle,
                y - 0.15,
                0,
                east - stairEnd,
                0.3,
                south - north,
            ]);
            lights.push([
                middle,
                y - 0.32,
                0,
                (east - stairEnd) * 0.6,
                0.04,
                0.25,
            ]);
        }

        if (beside > 0.3) {
            concrete.push([
                (west + stairEnd) / 2,
                y - 0.15,
                south - beside / 2,
                stairEnd - west,
                0.3,
                beside,
            ]);
        }
    }

    return [
        boxMesh(
            concrete,
            new THREE.MeshLambertMaterial({ color: CONCRETE_COLOR }),
        ),
        boxMesh(
            lights,
            new THREE.MeshBasicMaterial({ color: STRIP_LIGHT_COLOR }),
        ),
    ];
}

/** A snowy flat roof over the top, just wider than the glass. */
function roof(length: number, height: number, breadth: number): THREE.Mesh {
    return new THREE.Mesh(
        new THREE.BoxGeometry(length + 0.3, 0.4, breadth + 0.3).translate(
            0,
            height + 0.2,
            0,
        ),
        new THREE.MeshLambertMaterial({ color: ROOF_COLOR }),
    );
}

/** Boxes given as centre and size, all drawn at once. */
function boxMesh(boxes: Box[], material: THREE.Material): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        material,
        boxes.length,
    );
    const place = new THREE.Object3D();

    boxes.forEach(([x, y, z, width, height, depth], i) => {
        place.position.set(x, y, z);
        place.scale.set(width, height, depth);
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
    });
    mesh.computeBoundingSphere();

    return mesh;
}
