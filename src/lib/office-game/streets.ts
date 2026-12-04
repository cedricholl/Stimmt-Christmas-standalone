import * as THREE from 'three';
import { canvas2d } from './canvas';
import { footprintOf, seededRandom } from './city';
import { BLOCKS, BOLLARDS, CAR_PARKS, SQUARES, STREETS } from './roombeek';
import type { CarPark, Rect, Street } from './roombeek';
import type { Home } from './sh3d';

/**
 * The streets round the office, Dutch style: asphalt through roads, brick
 * paved streets and squares, red cycle paths, car parks with cars in them
 * and bollards; and street lamps along them. The lamps are no real lights,
 * every one would cost on every pixel: a glowing head, a halo round it and a
 * warm pool on the snow below, all drawn at once. In metres, on the street.
 */

/** How long (m) one stretch of a road's texture is. */
const ROAD_TILE = 8;
/** One tile of brick paving, in metres. */
const KLINKER_TILE = 2;
/** A parking space's width, and a row of spaces, an aisle and a row (m). */
const SPACE_WIDTH = 2.5;
const SPACE_DEPTH = 5;
const PARKING_MODULE = 16;
/** Share of the parking spaces with a car in them. */
const PARKED = 0.6;
const CAR_COLORS = [0x1c1f26, 0x8a8f99, 0x6b0f17, 0x23395b, 0xdfe2e6, 0x2f3b33];
/** Surfaces lie a little apart, so they don't flicker where they overlap. */
const SQUARE_LIFT = 0.04;
const STREET_LIFT: Record<Street['kind'], number> = {
    klinkers: 0.07,
    asphalt: 0.1,
    bikePath: 0.13,
};

/** A street lamp every this many metres, on alternate sides of the road. */
const LAMP_EVERY = 22;
const LAMP_HEIGHT = 6;
/** How far (m) the lamp hangs out over the road from its pole. */
const LAMP_REACH = 0.8;
const LAMP_COLOR = 0xffc27a;
/** Sizes (m) of the glow round a lamp and the pool of light under it. */
const HALO_SIZE = 3;
const POOL_SIZE = 12;

type LampSpot = { x: number; z: number; towardX: number; towardZ: number };

export function buildStreets(home: Home, streetDepth: number): THREE.Group {
    const random = seededRandom(1712);
    const group = new THREE.Group();

    const klinkers = klinkerTexture();

    for (const kind of ['asphalt', 'klinkers', 'bikePath'] as const) {
        group.add(
            streetMesh(
                STREETS.filter((street) => street.kind === kind),
                kind,
                klinkers,
            ),
        );
    }

    group.add(
        flatMesh(
            SQUARES.map((square) => rectCorners(square, KLINKER_TILE)),
            SQUARE_LIFT,
            klinkers,
        ),
        flatMesh(CAR_PARKS.map(carParkCorners), SQUARE_LIFT, carParkTexture()),
        ...parkedCars(random),
        bollards(),
        ...lampMeshes(lampSpots(home)),
    );
    group.position.y = -streetDepth;

    return group;
}

/**
 * Every street of one kind as flat strips along its points, the klinker
 * streets paved with `klinkers`.
 */
function streetMesh(
    streets: Street[],
    kind: Street['kind'],
    klinkers: THREE.Texture,
): THREE.Mesh {
    const quads: number[][][] = [];

    for (const { width, points } of streets) {
        // Brick paving tiles across the street; the others span it.
        const across = kind === 'klinkers' ? width / KLINKER_TILE : 1;
        const tile = kind === 'klinkers' ? KLINKER_TILE : ROAD_TILE;
        let along = 0;

        points.slice(1).forEach(([x2, z2], i) => {
            const [x1, z1] = points[i];
            const length = Math.hypot(x2 - x1, z2 - z1);
            const sideX = (-(z2 - z1) / length) * (width / 2);
            const sideZ = ((x2 - x1) / length) * (width / 2);
            const v1 = along / tile;
            const v2 = (along + length) / tile;
            quads.push([
                [x1 - sideX, z1 - sideZ, 0, v1],
                [x1 + sideX, z1 + sideZ, across, v1],
                [x2 + sideX, z2 + sideZ, across, v2],
                [x2 - sideX, z2 - sideZ, 0, v2],
            ]);
            along += length;
        });
    }

    const texture = {
        asphalt: () => roadTexture('#3a3f47', '#c9c3a8'),
        klinkers: () => klinkers,
        bikePath: () => roadTexture('#7a2e2a', null),
    }[kind]();

    return flatMesh(quads, STREET_LIFT[kind], texture);
}

/**
 * Flat quads lying on the street at a height, each corner given as x, z,
 * u, v. Drawn from both sides: which way round the corners go depends on
 * the way a street runs.
 */
function flatMesh(
    quads: number[][][],
    lift: number,
    texture: THREE.Texture,
): THREE.Mesh {
    const positions: number[] = [];
    const uvs: number[] = [];

    for (const corners of quads) {
        for (const i of [0, 2, 1, 0, 3, 2]) {
            const [x, z, u, v] = corners[i];
            positions.push(x, lift, z);
            uvs.push(u, v);
        }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute(
        'normal',
        new THREE.Float32BufferAttribute(
            positions.map((_, i) => (i % 3 === 1 ? 1 : 0)),
            3,
        ),
    );

    return new THREE.Mesh(
        geometry,
        new THREE.MeshLambertMaterial({ map: texture, side: THREE.DoubleSide }),
    );
}

/** A rectangle's corners, its texture repeating every `tile` metres. */
function rectCorners(
    { left, right, top, bottom }: Rect,
    tile: number,
): number[][] {
    return [
        [left, top, left / tile, top / tile],
        [right, top, right / tile, top / tile],
        [right, bottom, right / tile, bottom / tile],
        [left, bottom, left / tile, bottom / tile],
    ];
}

/**
 * A car park's corners: u runs along its aisles, one parking space per
 * repeat, and v across them, one row, aisle and row per repeat.
 */
function carParkCorners(park: CarPark): number[][] {
    const { left, right, top, bottom } = park;
    const uv = (x: number, z: number): number[] =>
        park.aislesAlong === 'x'
            ? [x / SPACE_WIDTH, (z - top) / PARKING_MODULE]
            : [z / SPACE_WIDTH, (x - left) / PARKING_MODULE];

    return [
        [left, top, ...uv(left, top)],
        [right, top, ...uv(right, top)],
        [right, bottom, ...uv(right, bottom)],
        [left, bottom, ...uv(left, bottom)],
    ];
}

/**
 * Cars in most of the spaces, snow on their roofs: their bodies in one
 * colour each, the snowy cabins all alike.
 */
function parkedCars(random: () => number): THREE.InstancedMesh[] {
    const spots: Array<{ x: number; z: number; turn: number }> = [];

    for (const park of CAR_PARKS) {
        const alongX = park.aislesAlong === 'x';
        const [from, to] = alongX
            ? [park.left, park.right]
            : [park.top, park.bottom];
        const [start, span] = alongX
            ? [park.top, park.bottom - park.top]
            : [park.left, park.right - park.left];

        for (let module = 0; module * PARKING_MODULE < span; module++) {
            for (const row of [
                SPACE_DEPTH / 2,
                PARKING_MODULE - SPACE_DEPTH / 2,
            ]) {
                const across = module * PARKING_MODULE + row;

                if (across + SPACE_DEPTH / 2 > span) {
                    continue;
                }

                for (
                    let along = Math.ceil(from / SPACE_WIDTH) * SPACE_WIDTH;
                    along + SPACE_WIDTH <= to;
                    along += SPACE_WIDTH
                ) {
                    if (random() > PARKED) {
                        continue;
                    }

                    const middle = along + SPACE_WIDTH / 2;
                    spots.push(
                        alongX
                            ? { x: middle, z: start + across, turn: 0 }
                            : {
                                  x: start + across,
                                  z: middle,
                                  turn: Math.PI / 2,
                              },
                    );
                }
            }
        }
    }

    const bodies = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1.8, 0.75, 4.3).translate(0, 0.65, 0),
        new THREE.MeshLambertMaterial(),
        spots.length,
    );
    const cabins = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1.6, 0.55, 2.3).translate(0, 1.3, -0.2),
        new THREE.MeshLambertMaterial({ color: 0xe4e9f0 }),
        spots.length,
    );
    const place = new THREE.Object3D();
    const color = new THREE.Color();

    spots.forEach(({ x, z, turn }, i) => {
        place.position.set(x, 0, z);
        place.rotation.y = turn + (random() < 0.5 ? 0 : Math.PI);
        place.updateMatrix();
        bodies.setMatrixAt(i, place.matrix);
        cabins.setMatrixAt(i, place.matrix);
        bodies.setColorAt(
            i,
            color.setHex(CAR_COLORS[Math.floor(random() * CAR_COLORS.length)]),
        );
    });

    for (const mesh of [bodies, cabins]) {
        mesh.computeBoundingSphere();
    }

    return [bodies, cabins];
}

function bollards(): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.08, 0.08, 0.9, 8).translate(0, 0.45, 0),
        new THREE.MeshLambertMaterial({ color: 0x3b3f46 }),
        BOLLARDS.length,
    );
    const place = new THREE.Object3D();

    BOLLARDS.forEach(([x, z], i) => {
        place.position.set(x, 0, z);
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
    });
    mesh.computeBoundingSphere();

    return mesh;
}

/**
 * Where each lamp stands: along every street that has them, at its edge on
 * alternate sides, never on a building, with the side of the street its
 * head hangs out over.
 */
function lampSpots(home: Home): LampSpot[] {
    const solid = [footprintOf(home), ...BLOCKS];
    const spots: LampSpot[] = [];

    for (const { width, points, hasLamps } of STREETS) {
        if (!hasLamps) {
            continue;
        }

        let i = 0;

        points.slice(1).forEach(([x2, z2], segment) => {
            const [x1, z1] = points[segment];
            const length = Math.hypot(x2 - x1, z2 - z1);
            const alongX = (x2 - x1) / length;
            const alongZ = (z2 - z1) / length;

            for (let d = LAMP_EVERY / 2; d < length; d += LAMP_EVERY, i++) {
                const side = i % 2 === 0 ? 1 : -1;
                const towardX = alongZ * side;
                const towardZ = -alongX * side;
                const x = x1 + alongX * d - towardX * (width / 2 + 0.4);
                const z = z1 + alongZ * d - towardZ * (width / 2 + 0.4);
                const isOnBuilding = solid.some(
                    ({ left, right, top, bottom }) =>
                        x > left - 0.5 &&
                        x < right + 0.5 &&
                        z > top - 0.5 &&
                        z < bottom + 0.5,
                );

                if (!isOnBuilding) {
                    spots.push({ x, z, towardX, towardZ });
                }
            }
        });
    }

    return spots;
}

/** The poles, the heads, their halos and the pools of light under them. */
function lampMeshes(spots: LampSpot[]): THREE.Object3D[] {
    const poles = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.07, 0.1, LAMP_HEIGHT, 6).translate(
            0,
            LAMP_HEIGHT / 2,
            0,
        ),
        new THREE.MeshLambertMaterial({ color: 0x2a2e36 }),
        spots.length,
    );
    const heads = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.35, 0.12, 0.35),
        new THREE.MeshBasicMaterial({ color: LAMP_COLOR }),
        spots.length,
    );
    const glow = glowTexture();
    const pools = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(POOL_SIZE, POOL_SIZE).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
            map: glow,
            color: LAMP_COLOR,
            transparent: true,
            opacity: 0.55,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        }),
        spots.length,
    );
    const haloPositions: number[] = [];
    const place = new THREE.Object3D();

    spots.forEach(({ x, z, towardX, towardZ }, i) => {
        place.position.set(x, 0, z);
        place.updateMatrix();
        poles.setMatrixAt(i, place.matrix);

        const headX = x + towardX * LAMP_REACH;
        const headZ = z + towardZ * LAMP_REACH;
        place.position.set(headX, LAMP_HEIGHT, headZ);
        place.updateMatrix();
        heads.setMatrixAt(i, place.matrix);

        place.position.set(headX, 0.16, headZ);
        place.updateMatrix();
        pools.setMatrixAt(i, place.matrix);

        haloPositions.push(headX, LAMP_HEIGHT - 0.1, headZ);
    });

    const haloGeometry = new THREE.BufferGeometry();
    haloGeometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(haloPositions, 3),
    );
    const halos = new THREE.Points(
        haloGeometry,
        new THREE.PointsMaterial({
            size: HALO_SIZE,
            map: glow,
            color: LAMP_COLOR,
            transparent: true,
            opacity: 0.7,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        }),
    );
    // Only seen: never in the way of a click or a dart.
    halos.raycast = () => {};

    // The instances spread far beyond the one model they're made of.
    for (const mesh of [poles, heads, pools]) {
        mesh.computeBoundingSphere();
    }

    return [poles, heads, pools, halos];
}

/**
 * A road with snow pushed to its edges and packed snow between the tyre
 * tracks, with a dashed line down the middle if it has one; across the road
 * is u, along it v.
 */
function roadTexture(
    surface: string,
    line: string | null,
): THREE.CanvasTexture {
    const width = 128;
    const length = 256;
    const { canvas, context } = canvas2d(width, length);

    const across = context.createLinearGradient(0, 0, width, 0);
    across.addColorStop(0, '#d9e0ea');
    across.addColorStop(0.12, '#8d96a3');
    across.addColorStop(0.2, surface);
    across.addColorStop(0.8, surface);
    across.addColorStop(0.88, '#8d96a3');
    across.addColorStop(1, '#d9e0ea');
    context.fillStyle = across;
    context.fillRect(0, 0, width, length);

    context.fillStyle = 'rgba(200, 208, 220, 0.25)';

    for (const x of [0.3, 0.5, 0.7]) {
        context.fillRect(width * x - 6, 0, 12, length);
    }

    if (line) {
        context.fillStyle = line;

        for (let y = 0; y < length; y += 64) {
            context.fillRect(width / 2 - 2, y, 4, 36);
        }
    }

    snowSpecks(context, width, length);

    return repeating(canvas);
}

/** Brick paving laid in a running bond, dusted with snow. */
function klinkerTexture(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, context } = canvas2d(size, size);
    const random = seededRandom(31);
    const brick = { width: 16, height: 8 };

    for (let row = 0; row < size / brick.height; row++) {
        const offset = row % 2 === 0 ? 0 : brick.width / 2;

        for (let x = -offset; x < size; x += brick.width) {
            const shade = 70 + Math.floor(random() * 30);
            context.fillStyle = `rgb(${shade + 30}, ${shade + 6}, ${shade})`;
            context.fillRect(
                x + 1,
                row * brick.height + 1,
                brick.width - 2,
                brick.height - 2,
            );
        }
    }

    context.fillStyle = 'rgba(222, 228, 238, 0.45)';
    context.fillRect(0, 0, size, size);
    snowSpecks(context, size, size);

    const texture = repeating(canvas);
    texture.wrapS = THREE.RepeatWrapping;

    return texture;
}

/**
 * One parking space along u and a row of spaces, an aisle and another row
 * across v, with white lines between the spaces.
 */
function carParkTexture(): THREE.CanvasTexture {
    const width = 32;
    const length = 205;
    const { canvas, context } = canvas2d(width, length);
    const row = (SPACE_DEPTH / PARKING_MODULE) * length;

    context.fillStyle = '#4a4f57';
    context.fillRect(0, 0, width, length);
    context.fillStyle = '#e8ecf2';
    context.fillRect(0, 0, 2, row);
    context.fillRect(0, length - row, 2, row);
    snowSpecks(context, width, length);

    const texture = repeating(canvas);
    texture.wrapS = THREE.RepeatWrapping;

    return texture;
}

function snowSpecks(
    context: CanvasRenderingContext2D,
    width: number,
    height: number,
): void {
    const random = seededRandom(width * height);

    for (let i = 0; i < (width * height) / 80; i++) {
        context.fillStyle = `rgba(230, 236, 245, ${random() * 0.35})`;
        context.fillRect(random() * width, random() * height, 2, 2);
    }
}

function repeating(canvas: HTMLCanvasElement): THREE.CanvasTexture {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;

    return texture;
}

/** A soft round glow, bright in the middle and gone at the edge. */
function glowTexture(): THREE.CanvasTexture {
    const size = 64;
    const { canvas, context } = canvas2d(size, size);
    const glow = context.createRadialGradient(
        size / 2,
        size / 2,
        0,
        size / 2,
        size / 2,
        size / 2,
    );
    glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
    glow.addColorStop(0.3, 'rgba(255, 255, 255, 0.45)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, size, size);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    return texture;
}
