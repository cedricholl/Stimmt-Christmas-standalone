import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Christmas toys, each made of a few simple shapes in their own colours,
 * merged into one geometry: a teddy bear, a toy train, a rocking horse, a
 * snowman, a nutcracker, a drum, a stack of blocks, crossed candy canes, a
 * gingerbread man, a Santa hat and a candle. Each stands on y = 0 facing +z, in
 * centimetres. All of one kind are one instanced mesh.
 */

export const TOY_KINDS = [
    'teddy',
    'train',
    'rockingHorse',
    'snowman',
    'nutcracker',
    'drum',
    'blocks',
    'candyCanes',
    'gingerbread',
    'santaHat',
    'candle',
] as const;

export type ToyKind = (typeof TOY_KINDS)[number];

/** A toy where it stands (cm): plan x and y, its height off the floor. */
export type Toy = {
    kind: ToyKind;
    x: number;
    y: number;
    elevation: number;
    /** Plan radians, as a piece's: at 0 it faces south. */
    angle: number;
    scale: number;
    /** Leaning sideways, in radians: a hat on a monitor's corner. */
    tilt?: number;
};

/**
 * How far (cm, at scale 1) each toy reaches either way from its middle:
 * across it (x), and from front to back (z).
 */
export const TOY_SIZE: Record<ToyKind, [number, number]> = {
    teddy: [13, 13],
    train: [10, 28],
    rockingHorse: [11, 36],
    snowman: [29, 17],
    nutcracker: [10, 7],
    drum: [13, 13],
    blocks: [12, 17],
    candyCanes: [20, 11],
    gingerbread: [9, 10],
    santaHat: [12, 10],
    candle: [5, 5],
};

/** A candle's height (cm, at scale 1), up to its wick's tip. */
export const CANDLE_HEIGHT = 12;

const RED = 0xc0182a;
const DARK_RED = 0x8f1d22;
const GREEN = 0x1d6b3a;
const BLUE = 0x2a4f9e;
const GOLD = 0xd4a531;
const WHITE = 0xf2efe8;
const BLACK = 0x1b1a1a;
const SKIN = 0xf0c9a5;
const FUR = 0x8a5a33;
const FUR_LIGHT = 0xd9b48a;
const WOOD = 0xb07a45;
const GINGER = 0xa8642c;
const CARROT = 0xf07a1a;
const YELLOW = 0xf2c230;
const WAX = 0xf3e6cc;
const FLAME = 0xffd27a;

export function toyMeshes(toys: Toy[]): THREE.InstancedMesh[] {
    const place = new THREE.Object3D();
    place.rotation.order = 'YXZ';

    return TOY_KINDS.flatMap((kind) => {
        const ofKind = toys.filter((toy) => toy.kind === kind);

        if (ofKind.length === 0) {
            return [];
        }

        const mesh = new THREE.InstancedMesh(
            MODELS[kind](),
            new THREE.MeshStandardMaterial({
                vertexColors: true,
                roughness: 0.55,
            }),
            ofKind.length,
        );

        ofKind.forEach((toy, i) => {
            place.position.set(toy.x, toy.elevation, toy.y);
            place.rotation.set(0, -toy.angle, toy.tilt ?? 0);
            place.scale.setScalar(toy.scale);
            place.updateMatrix();
            mesh.setMatrixAt(i, place.matrix);
        });
        mesh.computeBoundingSphere();

        return [mesh];
    });
}

const MODELS: Record<ToyKind, () => THREE.BufferGeometry> = {
    teddy,
    train,
    rockingHorse,
    snowman,
    nutcracker,
    drum,
    blocks,
    candyCanes,
    gingerbread,
    santaHat,
    candle,
};

/**
 * One coloured part of a toy. Every part is made unindexed and without
 * texture coordinates, so any of them merge together.
 */
export function part(
    geometry: THREE.BufferGeometry,
    hex: number,
): THREE.BufferGeometry {
    const shape = geometry.index ? geometry.toNonIndexed() : geometry;
    shape.deleteAttribute('uv');
    const color = new THREE.Color(hex);
    const colors = new Float32Array(shape.getAttribute('position').count * 3);

    for (let i = 0; i < colors.length; i += 3) {
        colors[i] = color.r;
        colors[i + 1] = color.g;
        colors[i + 2] = color.b;
    }

    shape.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    return shape;
}

export function ball(
    radius: number,
    hex: number,
    [x, y, z]: [number, number, number],
    [sx, sy, sz]: [number, number, number] = [1, 1, 1],
): THREE.BufferGeometry {
    return part(
        new THREE.SphereGeometry(radius, 12, 8)
            .scale(sx, sy, sz)
            .translate(x, y, z),
        hex,
    );
}

/** A cylinder standing upright, its foot at y. */
export function post(
    radius: number,
    height: number,
    hex: number,
    [x, y, z]: [number, number, number],
    topRadius = radius,
): THREE.BufferGeometry {
    return part(
        new THREE.CylinderGeometry(topRadius, radius, height, 14).translate(
            x,
            y + height / 2,
            z,
        ),
        hex,
    );
}

export function box(
    [width, height, depth]: [number, number, number],
    hex: number,
    [x, y, z]: [number, number, number],
): THREE.BufferGeometry {
    return part(
        new THREE.BoxGeometry(width, height, depth).translate(x, y, z),
        hex,
    );
}

/** A wheel or disc on its side, turning about x. */
function wheel(
    radius: number,
    thickness: number,
    hex: number,
    [x, y, z]: [number, number, number],
): THREE.BufferGeometry {
    return part(
        new THREE.CylinderGeometry(radius, radius, thickness, 14)
            .rotateZ(Math.PI / 2)
            .translate(x, y, z),
        hex,
    );
}

/** A sitting teddy bear with a red bow, about 32 cm tall. */
function teddy(): THREE.BufferGeometry {
    return mergeGeometries([
        ball(9, FUR, [0, 11, 0], [1, 1.15, 0.9]),
        ball(5.5, FUR_LIGHT, [0, 10, 5], [1, 1.2, 0.6]),
        ball(7, FUR, [0, 25, 0.5]),
        ball(2.6, FUR, [-5, 30.5, 0]),
        ball(2.6, FUR, [5, 30.5, 0]),
        ball(3, FUR_LIGHT, [0, 23.5, 6]),
        ball(1, BLACK, [0, 24.6, 8.8]),
        ball(0.9, BLACK, [-2.6, 27, 6]),
        ball(0.9, BLACK, [2.6, 27, 6]),
        ball(3.4, FUR, [-9, 14, 2], [1, 1.9, 1]),
        ball(3.4, FUR, [9, 14, 2], [1, 1.9, 1]),
        ball(4, FUR, [-5, 4, 6], [1, 1, 1.7]),
        ball(4, FUR, [5, 4, 6], [1, 1, 1.7]),
        part(
            new THREE.TorusGeometry(4.6, 1.1, 6, 14)
                .rotateX(Math.PI / 2)
                .translate(0, 18.5, 0.5),
            RED,
        ),
        ball(1.8, RED, [0, 18.5, 5.4], [1.8, 1, 0.7]),
    ]);
}

/** A wooden engine pulling a wagon, about 56 cm long. */
function train(): THREE.BufferGeometry {
    const wheels = (z: number, radius: number): THREE.BufferGeometry[] => [
        wheel(radius, 2, BLACK, [-8, radius, z]),
        wheel(radius, 2, BLACK, [8, radius, z]),
    ];

    return mergeGeometries([
        // The engine, at the front.
        box([14, 4, 30], DARK_RED, [0, 6, 12]),
        part(
            new THREE.CylinderGeometry(6, 6, 18, 14)
                .rotateX(Math.PI / 2)
                .translate(0, 14, 17),
            RED,
        ),
        box([14, 15, 11], RED, [0, 15.5, 2]),
        box([16, 2, 13], BLACK, [0, 24, 2]),
        post(2.2, 8, BLACK, [0, 19, 22], 3),
        part(
            new THREE.CylinderGeometry(3, 3, 1.5, 14)
                .rotateX(Math.PI / 2)
                .translate(0, 14, 26.5),
            GOLD,
        ),
        ...wheels(22, 4.5),
        ...wheels(10, 4.5),
        ...wheels(2, 3.5),
        // The wagon behind, full of presents.
        box([14, 9, 17], BLUE, [0, 9, -16]),
        box([7, 7, 7], GOLD, [-2.5, 17, -13]),
        box([6, 6, 6], GREEN, [3, 16.5, -19]),
        ...wheels(-10, 3.5),
        ...wheels(-22, 3.5),
        box([3, 2, 4], BLACK, [0, 6, -4]),
    ]);
}

/** A white rocking horse with a red saddle, about 62 cm tall, 72 long. */
function rockingHorse(): THREE.BufferGeometry {
    const rocker = (x: number): THREE.BufferGeometry =>
        part(
            new THREE.TorusGeometry(70, 1.6, 6, 24, 1.05)
                .rotateZ(-Math.PI / 2 - 0.525)
                .rotateY(Math.PI / 2)
                .translate(x, 72, 0),
            WOOD,
        );
    const leg = (x: number, z: number): THREE.BufferGeometry =>
        part(
            new THREE.CylinderGeometry(2.2, 1.8, 26, 8)
                .rotateX(z > 0 ? 0.25 : -0.25)
                .translate(x, 17, z),
            WHITE,
        );

    return mergeGeometries([
        rocker(-9),
        rocker(9),
        box([20, 2, 4], WOOD, [0, 4.5, 20]),
        box([20, 2, 4], WOOD, [0, 4.5, -20]),
        leg(-6, 14),
        leg(6, 14),
        leg(-6, -14),
        leg(6, -14),
        part(
            new THREE.CapsuleGeometry(9, 26, 6, 12)
                .rotateX(Math.PI / 2)
                .translate(0, 35, 0),
            WHITE,
        ),
        box([19, 3, 14], RED, [0, 44, -2]),
        box([20, 10, 2], GOLD, [0, 38, -2]),
        // Neck and head, reaching up and out at the front.
        part(
            new THREE.CapsuleGeometry(5.5, 14, 6, 10)
                .rotateX(0.6)
                .translate(0, 48, 16),
            WHITE,
        ),
        part(
            new THREE.CapsuleGeometry(5, 10, 6, 10)
                .rotateX(1.3)
                .translate(0, 56, 24),
            WHITE,
        ),
        box([2.5, 16, 4], RED, [0, 52, 12]),
        ball(1.2, BLACK, [-4.2, 58, 24]),
        ball(1.2, BLACK, [4.2, 58, 24]),
        ball(2, WHITE, [-2.5, 63, 21], [1, 1.6, 0.8]),
        ball(2, WHITE, [2.5, 63, 21], [1, 1.6, 0.8]),
        part(
            new THREE.ConeGeometry(3, 18, 8)
                .rotateX(-2.2)
                .translate(0, 34, -24),
            RED,
        ),
    ]);
}

/** A snowman in a top hat and a red scarf, about 76 cm tall. */
function snowman(): THREE.BufferGeometry {
    return mergeGeometries([
        ball(17, WHITE, [0, 16, 0]),
        ball(12, WHITE, [0, 40, 0]),
        ball(9, WHITE, [0, 57, 0]),
        post(9.5, 1.5, BLACK, [0, 64, 0]),
        post(6, 11, BLACK, [0, 65, 0]),
        post(6.2, 2, RED, [0, 66, 0]),
        part(
            new THREE.ConeGeometry(1.4, 8, 8)
                .rotateX(Math.PI / 2)
                .translate(0, 57, 12),
            CARROT,
        ),
        ball(1, BLACK, [-3, 60, 7.8]),
        ball(1, BLACK, [3, 60, 7.8]),
        ball(1.3, BLACK, [0, 44, 11.6]),
        ball(1.3, BLACK, [0, 38, 11.8]),
        ball(1.3, BLACK, [0, 32, 11]),
        part(
            new THREE.TorusGeometry(8.5, 2.4, 6, 16)
                .rotateX(Math.PI / 2)
                .translate(0, 50, 0),
            RED,
        ),
        box([4, 12, 1.5], RED, [5, 43, 9]),
        part(
            new THREE.CylinderGeometry(0.8, 0.8, 22, 6)
                .rotateZ(1.1)
                .translate(-19, 46, 0),
            WOOD,
        ),
        part(
            new THREE.CylinderGeometry(0.8, 0.8, 22, 6)
                .rotateZ(-1.1)
                .translate(19, 46, 0),
            WOOD,
        ),
    ]);
}

/** A nutcracker soldier, about 46 cm tall. */
function nutcracker(): THREE.BufferGeometry {
    return mergeGeometries([
        post(7, 2, BLACK, [0, 0, 0]),
        post(2.6, 7, BLACK, [-2.8, 2, 0]),
        post(2.6, 7, BLACK, [2.8, 2, 0]),
        post(2.4, 7, WHITE, [-2.8, 9, 0]),
        post(2.4, 7, WHITE, [2.8, 9, 0]),
        post(6, 14, RED, [0, 16, 0], 5.4),
        post(6.1, 2, BLACK, [0, 17, 0]),
        box([2.4, 2, 1], GOLD, [0, 18, 6]),
        ball(0.8, GOLD, [0, 23, 5.6]),
        ball(0.8, GOLD, [0, 26, 5.4]),
        post(1.9, 12, RED, [-7, 17, 0], 1.7),
        post(1.9, 12, RED, [7, 17, 0], 1.7),
        ball(1.7, SKIN, [-7, 16.5, 0]),
        ball(1.7, SKIN, [7, 16.5, 0]),
        box([6, 1.5, 5], GOLD, [-6.5, 29.5, 0]),
        box([6, 1.5, 5], GOLD, [6.5, 29.5, 0]),
        post(4.6, 9, SKIN, [0, 30, 0]),
        ball(0.7, BLACK, [-1.6, 36, 4.3]),
        ball(0.7, BLACK, [1.6, 36, 4.3]),
        ball(1, RED, [0, 34.5, 4.8]),
        box([7, 4, 2], WHITE, [0, 31.5, 4.2]),
        post(5, 12, BLACK, [0, 39, 0], 5.4),
        post(5.1, 1.6, GOLD, [0, 40, 0]),
        ball(1.5, GOLD, [0, 47, 3.5]),
    ]);
}

/** A toy drum with two drumsticks crossed on top, about 22 cm tall. */
function drum(): THREE.BufferGeometry {
    const stick = (turn: number): THREE.BufferGeometry[] => {
        const along = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn));

        return [
            part(
                new THREE.CylinderGeometry(0.5, 0.5, 18, 6)
                    .rotateZ(Math.PI / 2)
                    .rotateY(-turn)
                    .translate(0, 19.5, 0),
                WOOD,
            ),
            ball(
                1.2,
                WHITE,
                along
                    .multiplyScalar(9)
                    .add(new THREE.Vector3(0, 19.5, 0))
                    .toArray(),
            ),
        ];
    };

    return mergeGeometries([
        post(12, 17, RED, [0, 1, 0]),
        post(12.6, 1.6, GOLD, [0, 0, 0]),
        post(12.6, 1.6, GOLD, [0, 17, 0]),
        post(12, 0.6, WHITE, [0, 18.6, 0]),
        ...[0, 1, 2, 3, 4, 5].map((i) => {
            const turn = (i / 6) * Math.PI * 2;

            return part(
                new THREE.CylinderGeometry(0.4, 0.4, 17, 4)
                    .rotateX(0.5)
                    .translate(
                        Math.cos(turn) * 12.2,
                        9.5,
                        Math.sin(turn) * 12.2,
                    ),
                GOLD,
            );
        }),
        ...stick(0.5),
        ...stick(-0.5),
    ]);
}

/** Three wooden blocks, two side by side and one on top. */
function blocks(): THREE.BufferGeometry {
    return mergeGeometries([
        part(
            new THREE.BoxGeometry(10, 10, 10).rotateY(0.2).translate(-6, 5, 0),
            RED,
        ),
        part(
            new THREE.BoxGeometry(10, 10, 10).rotateY(-0.3).translate(6, 5, 1),
            BLUE,
        ),
        part(
            new THREE.BoxGeometry(10, 10, 10)
                .rotateY(0.6)
                .translate(0, 15, 0.5),
            YELLOW,
        ),
        part(
            new THREE.BoxGeometry(9, 9, 9).rotateY(0.9).translate(3, 4.5, 12),
            GREEN,
        ),
    ]);
}

/**
 * Two big candy canes crossed, stuck in a mound of snow: red and white
 * stripes winding round each.
 */
function candyCanes(): THREE.BufferGeometry {
    const cane = (lean: number): THREE.BufferGeometry => {
        const path = new THREE.CurvePath<THREE.Vector3>();
        const straight = 55;
        const hook = 9;
        path.add(
            new THREE.LineCurve3(
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(0, straight, 0),
            ),
        );
        path.add(
            new THREE.CubicBezierCurve3(
                new THREE.Vector3(0, straight, 0),
                new THREE.Vector3(0, straight + hook * 1.35, 0),
                new THREE.Vector3(hook * 2, straight + hook * 1.35, 0),
                new THREE.Vector3(hook * 2, straight, 0),
            ),
        );
        const tube = new THREE.TubeGeometry(path, 40, 2.2, 10).toNonIndexed();
        const uvs = tube.getAttribute('uv');
        const colors = new Float32Array(uvs.count * 3);
        const red = new THREE.Color(RED);
        const white = new THREE.Color(WHITE);

        for (let i = 0; i < uvs.count; i++) {
            const length = uvs.getX(i) * (straight + hook * 3.3);
            const stripe = Math.floor(length / 4 + uvs.getY(i) * 2) % 2;
            (stripe === 0 ? red : white).toArray(colors, i * 3);
        }

        tube.deleteAttribute('uv');
        tube.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        tube.computeVertexNormals();

        // Its foot on one side, leaning over to the other.
        return tube.rotateZ(lean).translate(lean * 20, 2, 0);
    };

    // The other turned round, so it leans the other way: they cross.
    return mergeGeometries([
        ball(13, WHITE, [0, 0, 0], [1, 0.45, 0.8]),
        cane(0.22),
        cane(0.22).rotateY(Math.PI).translate(0, 0, 0.5),
    ]);
}

/** A gingerbread man lying on his back, with white icing. */
function gingerbread(): THREE.BufferGeometry {
    const piece = (
        radius: number,
        [x, z]: [number, number],
        [sx, sz]: [number, number] = [1, 1],
    ): THREE.BufferGeometry =>
        part(
            new THREE.CylinderGeometry(radius, radius, 1.4, 14)
                .scale(sx, 1, sz)
                .translate(x, 0.7, z),
            GINGER,
        );

    return mergeGeometries([
        piece(3.6, [0, -8]),
        piece(4.2, [0, 0], [1, 1.3]),
        piece(1.8, [-5, -1.5], [1.9, 1]),
        piece(1.8, [5, -1.5], [1.9, 1]),
        piece(2, [-2.8, 6.5], [1, 1.9]),
        piece(2, [2.8, 6.5], [1, 1.9]),
        ball(0.6, WHITE, [-1.3, 1.5, -8.6]),
        ball(0.6, WHITE, [1.3, 1.5, -8.6]),
        ball(0.6, RED, [0, 1.5, -2]),
        ball(0.6, GREEN, [0, 1.5, 0.5]),
        ball(0.6, RED, [0, 1.5, 3]),
        part(
            new THREE.TorusGeometry(2, 0.35, 4, 10, Math.PI)
                .rotateX(Math.PI / 2)
                .translate(0, 1.5, -7),
            WHITE,
        ),
    ]);
}

/** A floppy Santa hat: its tip droops to one side, with a bobble. */
export function santaHat(): THREE.BufferGeometry {
    const height = 22;
    const cone = new THREE.ConeGeometry(8, height, 12, 6)
        .translate(0, height / 2 + 2, 0)
        .toNonIndexed();
    const positions = cone.getAttribute('position');

    for (let i = 0; i < positions.count; i++) {
        const up = (positions.getY(i) - 2) / height;
        positions.setX(i, positions.getX(i) + up * up * 11);
        positions.setY(i, positions.getY(i) - up * up * 7);
    }

    cone.computeVertexNormals();

    return mergeGeometries([
        part(cone, RED),
        part(
            new THREE.TorusGeometry(8, 2.6, 8, 18)
                .rotateX(Math.PI / 2)
                .translate(0, 2.4, 0),
            WHITE,
        ),
        ball(3, WHITE, [11, height - 4, 0]),
    ]);
}

/**
 * A pillar candle on a little gold dish, its flame lit. The flame's glow is
 * drawn with the fairy lights; this is only the flame's body.
 */
function candle(): THREE.BufferGeometry {
    return mergeGeometries([
        post(4.6, 1, GOLD, [0, 0, 0], 5),
        post(3, 9.5, WAX, [0, 1, 0]),
        post(0.25, 1, BLACK, [0, 10.5, 0]),
        ball(0.7, FLAME, [0, CANDLE_HEIGHT - 0.2, 0], [1, 2, 1]),
    ]);
}
