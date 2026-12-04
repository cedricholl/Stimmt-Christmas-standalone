import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Wrapped presents: a box in coloured paper, two ribbons round it and a bow
 * on top. Every present in the office is one of two instanced meshes, the
 * boxes and the ribbons. In plan centimetres.
 */

const PAPER = [
    0xb3202a, 0x1d6b3a, 0xd4a531, 0x2a4f9e, 0xe8e4dc, 0x7a2f7a, 0x2a9d9b,
    0xd8577e,
];
const RIBBONS = [0xf1d27a, 0xe8e4dc, 0xb3202a, 0x1d6b3a];
/** A ribbon's width, of the box's. */
const RIBBON_WIDTH = 0.16;

/** A present: its middle on the plan, the height it stands on, its size. */
export type Present = {
    x: number;
    y: number;
    elevation: number;
    width: number;
    depth: number;
    height: number;
    /** Plan radians, as a piece's. */
    angle: number;
};

export function presentMeshes(
    presents: Present[],
    random: () => number,
): THREE.InstancedMesh[] {
    const boxes = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
        new THREE.MeshStandardMaterial({ roughness: 0.6 }),
        presents.length,
    );
    const ribbons = new THREE.InstancedMesh(
        ribbonGeometry(),
        // Satin ribbon, with a sheen.
        new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.45 }),
        presents.length,
    );
    const place = new THREE.Object3D();
    const color = new THREE.Color();

    presents.forEach((present, i) => {
        const paper = Math.floor(random() * PAPER.length);
        // Never a ribbon the colour of its paper.
        let ribbon = Math.floor(random() * RIBBONS.length);

        if (RIBBONS[ribbon] === PAPER[paper]) {
            ribbon = (ribbon + 1) % RIBBONS.length;
        }

        place.position.set(present.x, present.elevation, present.y);
        place.rotation.y = -present.angle;
        place.scale.set(present.width, present.height, present.depth);
        place.updateMatrix();
        boxes.setMatrixAt(i, place.matrix);
        boxes.setColorAt(i, color.set(PAPER[paper]));
        ribbons.setMatrixAt(i, place.matrix);
        ribbons.setColorAt(i, color.set(RIBBONS[ribbon]));
    });

    for (const mesh of [boxes, ribbons]) {
        mesh.computeBoundingSphere();
    }

    return [boxes, ribbons];
}

/** Two bands round a unit box standing on the floor, and a bow on top. */
function ribbonGeometry(): THREE.BufferGeometry {
    const wrap = 1.02;
    const loop = (turn: number): THREE.BufferGeometry =>
        new THREE.TorusGeometry(0.11, 0.035, 6, 12)
            .scale(1, 1, 0.6)
            .rotateY(turn)
            .rotateZ(turn > 0 ? 0.5 : -0.5)
            .translate(Math.sign(turn) * 0.09, 1.08, 0);

    return mergeGeometries([
        new THREE.BoxGeometry(wrap, wrap, RIBBON_WIDTH).translate(0, 0.5, 0),
        new THREE.BoxGeometry(RIBBON_WIDTH, wrap, wrap).translate(0, 0.5, 0),
        loop(0.01),
        loop(-0.01),
    ]);
}
