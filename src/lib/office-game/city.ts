import * as THREE from 'three';
import { canvas2d } from './canvas';
import { planBounds } from './ceiling';
import { BLOCKS } from './roombeek';
import { buildStairwell } from './stairwell';
import type { Block, Rect } from './roombeek';
import type { Home } from './sh3d';

/**
 * The buildings round the office at night, as laid out in roombeek.ts:
 * flat-roofed blocks, red brick, terraced houses under pitched roofs, the
 * floors of our own building under the office, and the glass stairwell. The
 * buildings are one mesh with no lights of their own: the windows glow by
 * themselves. In metres; the
 * office floor is at 0 and the street at `-streetDepth`.
 */

const CM = 0.01;

/** One window bay across, and one floor up, in metres. */
const BAY = 3;
const FLOOR = 3.3;
/** Bays and floors drawn on the window texture before it repeats. */
const TEXTURE_BAYS = 8;
const TEXTURE_FLOORS = 8;
/** How high (m) a terraced house's roof rises over its walls. */
const ROOF_RISE = 3.5;

/** A facade: its wall, its dark windows, and how many of them are lit. */
type FacadeStyle = { wall: string; window: string; lit: number };

const MODERN: FacadeStyle = {
    wall: '#1d2433',
    window: '#2b3650',
    lit: 0.3,
};
/** Offices: most have gone home. */
const OFFICE: FacadeStyle = {
    wall: '#aeb6c0',
    window: '#1f3552',
    lit: 0.15,
};
/** Homes: more of them have the light on in the evening. */
const BRICK: FacadeStyle = {
    wall: '#6b3528',
    window: '#2a2629',
    lit: 0.45,
};
const LIT_WINDOWS = ['#ffd890', '#ffe7b8', '#fff1d6', '#ffc970'];
const FLAT_ROOF_COLOR = 0xc3ccd9;
/** Roof tiles under snow. */
const PITCHED_ROOF_COLOR = 0xd3d9e3;

/** The parts of the mesh, each drawn with its own material. */
const MODERN_WALLS = 0;
const BRICK_WALLS = 1;
const FLAT_ROOFS = 2;
const PITCHED_ROOFS = 3;
const OFFICE_WALLS = 4;
/** A spot on the window textures between the windows: plain wall. */
const PLAIN_WALL_UV = [0.01, 0.99];

/** The office's outline, in metres: from the outermost walls. */
export function footprintOf(home: Home): Rect {
    if (home.walls.length === 0) {
        return { left: 0, right: 0, top: 0, bottom: 0 };
    }

    const [minX, maxX, minY, maxY] = planBounds(home.walls);

    return {
        left: minX * CM,
        right: maxX * CM,
        top: minY * CM,
        bottom: maxY * CM,
    };
}

/**
 * A building standing on the street, with its wall height (m). The glass
 * stairwell is built on its own.
 */
type Building = Omit<Block, 'kind'> & {
    kind: Exclude<Block['kind'], 'glass'>;
    height: number;
};

/** Adds a flat polygon of 3 or 4 corners to a part of the mesh. */
type AddFace = (part: number, corners: number[][], uvs: number[][]) => void;

export function buildCity(home: Home, streetDepth: number): THREE.Group {
    const footprint = footprintOf(home);
    const random = seededRandom(1225);

    const buildings: Building[] = [
        // Our own building, under the office, just inside its walls.
        {
            kind: 'modern',
            left: footprint.left + 0.1,
            right: footprint.right - 0.1,
            top: footprint.top + 0.1,
            bottom: footprint.bottom - 0.1,
            floors: 0,
            height: streetDepth - 0.05,
        },
        ...BLOCKS.flatMap((block) =>
            block.kind === 'glass'
                ? []
                : [
                      {
                          ...block,
                          kind: block.kind,
                          height: block.floors * FLOOR,
                      },
                  ],
        ),
    ];

    const modern = windowTextures(random, MODERN);
    const brick = windowTextures(random, BRICK);
    const office = windowTextures(random, OFFICE);
    const mesh = new THREE.Mesh(buildingGeometry(buildings, random), [
        facadeMaterial(modern),
        facadeMaterial(brick),
        new THREE.MeshLambertMaterial({ color: FLAT_ROOF_COLOR }),
        new THREE.MeshLambertMaterial({ color: PITCHED_ROOF_COLOR }),
        facadeMaterial(office),
    ]);
    const city = new THREE.Group();
    city.add(
        mesh,
        ...BLOCKS.filter((block) => block.kind === 'glass').map((block) =>
            buildStairwell(block, block.floors),
        ),
    );
    city.position.y = -streetDepth;

    return city;
}

/**
 * Every building's walls (windows a bay and a floor per texture cell, each
 * building starting somewhere else on the texture) and its roof: flat, or
 * for terraced houses pitched along their length.
 */
function buildingGeometry(
    buildings: Building[],
    random: () => number,
): THREE.BufferGeometry {
    const parts = Array.from({ length: 5 }, () => ({
        positions: [] as number[],
        normals: [] as number[],
        uvs: [] as number[],
    }));

    // Corners go counter-clockwise seen from outside.
    const face: AddFace = (part, corners, uvs) => {
        const [a, b, c] = corners.map(
            ([x, y, z]) => new THREE.Vector3(x, y, z),
        );
        const normal = c.clone().sub(b).cross(a.clone().sub(b)).normalize();
        const order = corners.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];

        for (const i of order) {
            parts[part].positions.push(...corners[i]);
            parts[part].normals.push(normal.x, normal.y, normal.z);
            parts[part].uvs.push(...uvs[i]);
        }
    };

    for (const building of buildings) {
        const { left, right, top, bottom, height } = building;
        const walls = {
            modern: MODERN_WALLS,
            office: OFFICE_WALLS,
            brick: BRICK_WALLS,
            houses: BRICK_WALLS,
        }[building.kind];
        const u0 = Math.floor(random() * TEXTURE_BAYS) / TEXTURE_BAYS;
        const v0 = Math.floor(random() * TEXTURE_FLOORS) / TEXTURE_FLOORS;
        const v1 = v0 + height / FLOOR / TEXTURE_FLOORS;
        const wall = ([x1, z1]: number[], [x2, z2]: number[]): void => {
            const u1 = u0 + Math.hypot(x2 - x1, z2 - z1) / BAY / TEXTURE_BAYS;
            face(
                walls,
                [
                    [x1, 0, z1],
                    [x2, 0, z2],
                    [x2, height, z2],
                    [x1, height, z1],
                ],
                [
                    [u0, v0],
                    [u1, v0],
                    [u1, v1],
                    [u0, v1],
                ],
            );
        };

        wall([left, bottom], [right, bottom]);
        wall([right, bottom], [right, top]);
        wall([right, top], [left, top]);
        wall([left, top], [left, bottom]);

        if (building.kind === 'houses') {
            pitchedRoof(building, walls, face);

            continue;
        }

        face(
            FLAT_ROOFS,
            [
                [left, height, bottom],
                [right, height, bottom],
                [right, height, top],
                [left, height, top],
            ],
            [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
            ],
        );
    }

    const geometry = new THREE.BufferGeometry();
    const attribute = (
        key: 'positions' | 'normals' | 'uvs',
        size: number,
    ): THREE.BufferAttribute =>
        new THREE.Float32BufferAttribute(
            parts.flatMap((part) => part[key]),
            size,
        );
    geometry.setAttribute('position', attribute('positions', 3));
    geometry.setAttribute('normal', attribute('normals', 3));
    geometry.setAttribute('uv', attribute('uvs', 2));

    let start = 0;

    parts.forEach(({ positions }, part) => {
        geometry.addGroup(start, positions.length / 3, part);
        start += positions.length / 3;
    });

    return geometry;
}

/**
 * A terraced row's roof: two slopes meeting in a ridge along its length,
 * and the triangles of wall that close off both ends.
 */
function pitchedRoof(
    { left, right, top, bottom, height }: Building,
    walls: number,
    face: AddFace,
): void {
    const ridge = height + ROOF_RISE;
    // Plain wall between the windows, so the gable ends show none.
    const gableUvs = Array.from({ length: 3 }, () => PLAIN_WALL_UV);
    const roofUvs = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
    ];

    if (right - left >= bottom - top) {
        const middle = (top + bottom) / 2;
        face(
            PITCHED_ROOFS,
            [
                [left, height, bottom],
                [right, height, bottom],
                [right, ridge, middle],
                [left, ridge, middle],
            ],
            roofUvs,
        );
        face(
            PITCHED_ROOFS,
            [
                [right, height, top],
                [left, height, top],
                [left, ridge, middle],
                [right, ridge, middle],
            ],
            roofUvs,
        );
        face(
            walls,
            [
                [left, height, top],
                [left, height, bottom],
                [left, ridge, middle],
            ],
            gableUvs,
        );
        face(
            walls,
            [
                [right, height, bottom],
                [right, height, top],
                [right, ridge, middle],
            ],
            gableUvs,
        );

        return;
    }

    const middle = (left + right) / 2;
    face(
        PITCHED_ROOFS,
        [
            [right, height, bottom],
            [right, height, top],
            [middle, ridge, top],
            [middle, ridge, bottom],
        ],
        roofUvs,
    );
    face(
        PITCHED_ROOFS,
        [
            [left, height, top],
            [left, height, bottom],
            [middle, ridge, bottom],
            [middle, ridge, top],
        ],
        roofUvs,
    );
    face(
        walls,
        [
            [left, height, bottom],
            [right, height, bottom],
            [middle, ridge, bottom],
        ],
        gableUvs,
    );
    face(
        walls,
        [
            [right, height, top],
            [left, height, top],
            [middle, ridge, top],
        ],
        gableUvs,
    );
}

/**
 * A grid of windows in a wall, some lit: what the facade looks like, and
 * the same windows glowing where the light is on and black everywhere else.
 */
function windowTextures(
    random: () => number,
    style: FacadeStyle,
): {
    facade: THREE.CanvasTexture;
    glow: THREE.CanvasTexture;
} {
    const cell = 32;
    const width = cell * TEXTURE_BAYS;
    const height = cell * TEXTURE_FLOORS;
    const { canvas: facadeCanvas, context: facade } = canvas2d(width, height);
    const { canvas: glowCanvas, context: glow } = canvas2d(width, height);
    facade.fillStyle = style.wall;
    facade.fillRect(0, 0, width, height);
    glow.fillStyle = '#000';
    glow.fillRect(0, 0, width, height);

    for (let bay = 0; bay < TEXTURE_BAYS; bay++) {
        for (let floor = 0; floor < TEXTURE_FLOORS; floor++) {
            const x = bay * cell + 6;
            const y = floor * cell + 8;
            const paneWidth = cell - 12;
            const paneHeight = cell - 14;
            const isLit = random() < style.lit;
            const color = isLit
                ? LIT_WINDOWS[Math.floor(random() * LIT_WINDOWS.length)]
                : style.window;

            facade.fillStyle = color;
            facade.fillRect(x, y, paneWidth, paneHeight);

            if (isLit) {
                glow.fillStyle = color;
                glow.fillRect(x, y, paneWidth, paneHeight);
            }
        }
    }

    return {
        facade: canvasTexture(facadeCanvas),
        glow: canvasTexture(glowCanvas),
    };
}

/** A facade's walls, its lit windows glowing on their own after dark. */
function facadeMaterial({
    facade,
    glow,
}: {
    facade: THREE.Texture;
    glow: THREE.Texture;
}): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({
        map: facade,
        emissive: 0xffffff,
        emissiveMap: glow,
    });
}

function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;

    return texture;
}

/** The same town every time: a small seeded random number generator. */
export function seededRandom(seed: number): () => number {
    let state = seed;

    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
