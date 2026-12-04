import * as THREE from 'three';
import { canvas2d } from './canvas';
import { seededRandom } from './city';
import { FIELDS, HEDGES, TREE_ROWS, TREES, WOODS } from './roombeek';

/**
 * The green round the office, in winter: bare trees with snow on their
 * crowns, snowy hedges, and empty lots with dead grass poking through the
 * snow. Every tree is one of two instanced meshes, every hedge one of one.
 * In metres, on the street.
 */

const TRUNK_HEIGHT = 3;
const CROWN_RADIUS = 1.9;
/** Of a crown, the part above this (of its radius) is covered in snow. */
const SNOW_LINE = 0.6;
const BRANCHES = 0x2e2621;
const SNOW = 0xe8eef5;
const HEDGE_GREEN = 0x2f4a33;
const HEDGE_HEIGHT = 1.1;
const HEDGE_DEPTH = 0.9;
/** One tile of the snow on the empty lots, in metres. */
const FIELD_TILE = 4;
/** Lots lie just above the ground, below the streets. */
const FIELD_LIFT = 0.02;

/** A tree's place and size, 1 being an ordinary street tree. */
type Tree = { x: number; z: number; size: number };

export function buildNature(streetDepth: number): THREE.Group {
    const random = seededRandom(5);
    const group = new THREE.Group();
    group.add(fields(), ...trees(treeSpots(random), random), hedges());
    group.position.y = -streetDepth;

    return group;
}

/** Every tree: the single ones, the rows and the woods. */
function treeSpots(random: () => number): Tree[] {
    const spots: Tree[] = TREES.map(([x, z, size]) => ({ x, z, size }));

    for (const { from, to, every } of TREE_ROWS) {
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        const count = Math.max(1, Math.round(length / every));

        for (let i = 0; i <= count; i++) {
            spots.push({
                x: from[0] + ((to[0] - from[0]) * i) / count,
                z: from[1] + ((to[1] - from[1]) * i) / count,
                size: 0.85 + random() * 0.3,
            });
        }
    }

    for (const { left, right, top, bottom, trees } of WOODS) {
        for (let i = 0; i < trees; i++) {
            spots.push({
                x: THREE.MathUtils.lerp(left, right, random()),
                z: THREE.MathUtils.lerp(top, bottom, random()),
                size: 0.9 + random() * 0.6,
            });
        }
    }

    return spots;
}

/** Trunks and crowns; the crowns lumpy and turned every which way. */
function trees(spots: Tree[], random: () => number): THREE.InstancedMesh[] {
    const trunks = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.14, 0.22, TRUNK_HEIGHT, 6).translate(
            0,
            TRUNK_HEIGHT / 2,
            0,
        ),
        new THREE.MeshLambertMaterial({ color: 0x3a312b }),
        spots.length,
    );
    const crowns = new THREE.InstancedMesh(
        snowCapped(
            new THREE.IcosahedronGeometry(CROWN_RADIUS, 1)
                .scale(1, 1.2, 1)
                .translate(0, TRUNK_HEIGHT + CROWN_RADIUS * 0.9, 0),
            TRUNK_HEIGHT + CROWN_RADIUS * (0.9 + SNOW_LINE),
            BRANCHES,
        ),
        new THREE.MeshLambertMaterial({
            vertexColors: true,
            flatShading: true,
        }),
        spots.length,
    );
    const place = new THREE.Object3D();

    spots.forEach(({ x, z, size }, i) => {
        place.position.set(x, 0, z);
        place.rotation.y = random() * Math.PI * 2;
        place.scale.setScalar(size);
        place.updateMatrix();
        trunks.setMatrixAt(i, place.matrix);
        crowns.setMatrixAt(i, place.matrix);
    });

    for (const mesh of [trunks, crowns]) {
        mesh.computeBoundingSphere();
    }

    return [trunks, crowns];
}

/** Low snowy boxes from one end of each hedge to the other. */
function hedges(): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(
        snowCapped(
            new THREE.BoxGeometry(1, HEDGE_HEIGHT, HEDGE_DEPTH).translate(
                0,
                HEDGE_HEIGHT / 2,
                0,
            ),
            HEDGE_HEIGHT - 0.01,
            HEDGE_GREEN,
        ),
        new THREE.MeshLambertMaterial({ vertexColors: true }),
        HEDGES.length,
    );
    const place = new THREE.Object3D();

    HEDGES.forEach(({ from, to }, i) => {
        place.position.set((from[0] + to[0]) / 2, 0, (from[1] + to[1]) / 2);
        place.rotation.y = -Math.atan2(to[1] - from[1], to[0] - from[0]);
        place.scale.set(Math.hypot(to[0] - from[0], to[1] - from[1]), 1, 1);
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
    });
    mesh.computeBoundingSphere();

    return mesh;
}

/** Colours a geometry: snow above a height, its own colour below. */
function snowCapped(
    geometry: THREE.BufferGeometry,
    snowLine: number,
    below: number,
): THREE.BufferGeometry {
    const shape = geometry.index ? geometry.toNonIndexed() : geometry;
    const positions = shape.getAttribute('position');
    const colors: number[] = [];
    const snow = new THREE.Color(SNOW);
    const bare = new THREE.Color(below);

    for (let i = 0; i < positions.count; i++) {
        const color = positions.getY(i) >= snowLine ? snow : bare;
        colors.push(color.r, color.g, color.b);
    }

    shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    return shape;
}

/** The empty lots: snow with tufts of dead grass showing through. */
function fields(): THREE.Mesh {
    const positions: number[] = [];
    const uvs: number[] = [];

    for (const { left, right, top, bottom } of FIELDS) {
        const corners = [
            [left, top],
            [right, top],
            [right, bottom],
            [left, bottom],
        ];

        // Counter-clockwise seen from above, so they face up.
        for (const i of [0, 3, 2, 0, 2, 1]) {
            const [x, z] = corners[i];
            positions.push(x, FIELD_LIFT, z);
            uvs.push(x / FIELD_TILE, z / FIELD_TILE);
        }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.computeVertexNormals();

    return new THREE.Mesh(
        geometry,
        new THREE.MeshLambertMaterial({ map: fieldTexture() }),
    );
}

function fieldTexture(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, context } = canvas2d(size, size);
    const random = seededRandom(77);

    context.fillStyle = '#d6dde8';
    context.fillRect(0, 0, size, size);

    for (let i = 0; i < 260; i++) {
        const shade = 70 + Math.floor(random() * 40);
        context.fillStyle = `rgba(${shade + 20}, ${shade + 15}, ${shade - 10}, ${0.3 + random() * 0.4})`;
        context.fillRect(
            random() * size,
            random() * size,
            1 + random() * 2,
            2 + random() * 3,
        );
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;

    return texture;
}
