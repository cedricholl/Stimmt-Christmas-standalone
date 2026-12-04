import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Collider } from './build-level';
import { canvas2d } from './canvas';
import { planBounds, segmentDistance } from './ceiling';
import { seededRandom } from './city';
import type { Twinkle } from './fairy-lights';
import { presentMeshes } from './presents';
import type { Present } from './presents';
import type { Area, Scattered, TopOf } from './scatter';
import { scatterToys, SHELF_UNIT, shelfBoards } from './scatter';
import type { Home, Piece, Wall } from './sh3d';
import { toyMeshes } from './toys';
import type { Toy } from './toys';

/**
 * Christmas decorations: trees in the lounge and behind the curtains, hung
 * with baubles and lights and topped with a star, with presents under them; pine garlands with baubles
 * along the shelves and the counter of the bar, high on a few long walls and
 * in a swag over every door, under its wreath; and toys and
 * presents all over the office (see scatter.ts). The tree's
 * lights and its star are glows, drawn with the fairy lights. Every kind of
 * thing is one mesh, the baubles of tree, garlands and wreaths one instanced
 * mesh. In plan centimetres (plan y is the scene's z), scaled to metres as a
 * whole.
 */

const CM = 0.01;

/**
 * Where the trees stand (plan cm): in the lounge, in view as you come in,
 * and in the middle of the room behind the curtains, glowing through them.
 */
const TREES: TreeSpot[] = [
    { x: 3200, y: 180 },
    { x: 1664, y: -331 },
];
/** The stand, the trunk above it, and the tiers of branches over that. */
const STAND_HEIGHT = 30;
const STAND_RADIUS = 28;
const TRUNK_HEIGHT = 40;
const TIERS = 5;
const LOWEST_TIER = 45;
const TIER_HEIGHT = 70;
const TIER_STEP = 36;
const WIDEST_TIER = 78;
/** Each tier up is this much (of the widest) narrower. */
const TIER_NARROWING = 0.17;
const NEEDLES = [0x1d4a2a, 0x24573a, 0x1a3f24];
const STAND_COLOR = 0x8f1d22;
const TRUNK_COLOR = 0x4a3426;
const TREE_BAUBLES = 44;
const TREE_BAUBLE_SIZE = 4.5;
/** Lights spiralling round the tree, this many times from bottom to top. */
const TREE_LIGHTS = 110;
const TREE_LIGHT_TURNS = 7;
const TREE_LIGHT_SIZE = 11;
const TREE_LIGHT_COLOURS = ['#ffc978', '#ff3b30', '#ffb000', '#3d8bff'];
const STAR_COLOR = 0xffd34d;
const STAR_GLOW = '#ffd27a';
const STAR_GLOW_SIZE = 80;
/**
 * The tree's own warm light, from about halfway up it: it lights the floor,
 * the presents and what stands round it, and nothing far off.
 */
const TREE_LIGHT_COLOR = 0xffa45c;
const TREE_LIGHT_INTENSITY = 4;
const TREE_LIGHT_HEIGHT = 1.2;
const TREE_LIGHT_REACH = 5;
/**
 * Its shadows start this far (m) out, past its own branches: from inside
 * them, the tree would hide its own light.
 */
const TREE_SHADOW_NEAR = 1.1;
/** A candle's flame glow (cm across) and colour. */
const FLAME_SIZE = 13;
const FLAME_COLOR = '#ffae4a';
/**
 * The warm pool of light candles throw on the table or shelf round them:
 * this far (cm) at most, kept within the edge, this colour and strength.
 */
const CANDLE_LIGHT_REACH = 30;
const CANDLE_LIGHT_COLOR = 0xff9440;
const CANDLE_LIGHT_STRENGTH = 0.3;
/** Just above the surface (cm), so it never flickers against it. */
const CANDLE_LIGHT_LIFT = 0.3;
/** The tree with its presents, as something you walk round. */
const TREE_FOOTPRINT = 170;
/** Kept free of other toys and presents round the tree, to see it whole. */
const TREE_CLEARANCE = 130;

/** Presents round the foot of the tree: [width, depth, height] in cm. */
const PRESENTS: Array<[number, number, number]> = [
    [40, 32, 28],
    [26, 26, 22],
    [34, 22, 16],
    [22, 22, 34],
    [46, 30, 20],
    [28, 20, 26],
    [20, 20, 16],
    [36, 36, 24],
];

const BAUBLE_COLOURS = [0xc0182a, 0xd4a531, 0xc9ccd2, 0x2a4f9e, 0x1d7a45];
const BERRY_COLOR = 0xb3121d;

/** Shelves (by name) that get a garland along their front edge. */
const SHELF = /^plank$/i;
/** Between two of a garland's hooks, how far it sags, and how thick it is. */
const GARLAND_HOOKS = 60;
const GARLAND_SAG = 14;
const GARLAND_THICKNESS = 4.5;
const GARLAND_COLOR = 0x234f2f;
const GARLAND_BAUBLE_SIZE = 3.5;
/** Kept clear (cm) at each end of a shelf. */
const SHELF_END = 10;
/**
 * Swags along the open shelving's boards: which board besides the top one
 * (from the bottom), between hooks this far apart, sagging this far (cm).
 */
const SHELF_UNIT_MIDDLE_BOARD = 2;
const SHELF_UNIT_HOOKS = 45;
const SHELF_UNIT_SAG = 10;
/** Swags along the front of the bar counter, just under its top. */
const BAR = /^bar$/i;
const BAR_HOOKS = 70;
const BAR_SAG = 16;
const BAR_BELOW_TOP = 3;
/**
 * A swag under each door's wreath: as wide as the door and this much more,
 * hung from this far (cm) below the wreath's middle, dipping this far.
 */
const DOOR_SWAG_WIDER = 50;
const DOOR_SWAG_BELOW_WREATH = 8;
const DOOR_SWAG_SAG = 20;
/**
 * Fuller garlands high on a few long walls, just above the fairy lights:
 * this far (cm) below the wall's top, between hooks with a bow on each.
 */
const WALL_GARLANDS = 8;
const WALL_GARLAND_SHORTEST = 400;
const WALL_GARLAND_DROP = 28;
const WALL_GARLAND_HOOKS = 120;
const WALL_GARLAND_SAG = 16;
const WALL_GARLAND_THICKNESS = 6;
const WALL_GARLAND_CORNER = 25;

/** A wreath's ring and branches, and how far (cm) above the door it hangs. */
const WREATH_RADIUS = 18;
const WREATH_THICKNESS = 6;
const WREATH_ABOVE_DOOR = 35;
const WREATH_COLOR = 0x214a2c;
const BOW_COLOR = 0xb01c26;
const WREATH_BERRIES = 7;
/** A wall must reach this far (cm) above a wreath's middle to hold it. */
const WREATH_HEADROOM = 60;
/** Gap (cm) between a wall's face and its wreath. */
const OFF_THE_WALL = 1;

/**
 * The shiba's head on the wall (by name), which gets a Santa hat; and which
 * you can click, for tokens (see office-game.ts).
 */
export const SHIBA = /shiba/i;
/**
 * Where its crown is, between the ears: this share of the way up the head,
 * and this share of its depth out from the wall. The hat is this share of
 * the head's width, and leans a little to one side.
 */
const SHIBA_CROWN_UP = 0.66;
const SHIBA_CROWN_OUT = 0.23;
const SHIBA_HAT_SIZE = 0.028;
const SHIBA_HAT_TILT = -0.2;

export type Decorations = {
    object: THREE.Group;
    colliders: Collider[];
    /**
     * The tree's lights and star, and the candles' flames, to glow, twinkle
     * and flicker with the fairy lights.
     */
    twinkles: Twinkle[];
    /** Real light from each tree, in metres: kept out of the scaled group. */
    lights: THREE.Light[];
};

/** A bauble, a berry: where, how big (cm), and its colour. */
type Ball = { at: THREE.Vector3; size: number; color: number };

/** Where a tree stands, its middle on the plan (cm). */
type TreeSpot = { x: number; y: number };

export function buildDecorations(
    home: Home,
    doors: Piece[],
    keepClear: Area[],
    topOf: TopOf,
): Decorations {
    const random = seededRandom(1224);
    const balls: Ball[] = [];
    const twinkles: Twinkle[] = [];
    const group = new THREE.Group();

    const scattered = scatterToys(
        home,
        doors,
        [
            ...TREES.map(({ x, y }) => ({
                x,
                y,
                halfWidth: TREE_CLEARANCE,
                halfDepth: TREE_CLEARANCE,
                cos: 1,
                sin: 0,
            })),
            ...keepClear,
        ],
        topOf,
        random,
    );

    group.add(
        ...TREES.flatMap((spot) => tree(spot, random, balls, twinkles)),
        ...presentMeshes(
            [
                ...TREES.flatMap((spot) => presentsUnderTree(spot, random)),
                ...scattered.presents,
            ],
            random,
        ),
        ...toyMeshes([...scattered.toys, ...hatsOnShibas(home)]),
    );

    const wreathPlaces = wreathsOverDoors(home, doors);
    const runs = [
        ...shelfGarlands(home),
        ...shelfUnitGarlands(home),
        ...barGarlands(home),
        ...doorSwags(wreathPlaces),
        ...wallGarlands(home, random),
    ];

    if (runs.length > 0) {
        group.add(...garlands(runs, random, balls));
    }

    if (wreathPlaces.length > 0) {
        group.add(...wreaths(wreathPlaces, random, balls));
    }

    group.add(baubles(balls));

    if (scattered.candleLight.length > 0) {
        group.add(candleLight(scattered.candleLight));
    }

    group.scale.setScalar(CM);

    for (const flame of scattered.flames) {
        twinkles.push({
            at: new THREE.Vector3(
                flame.x,
                flame.elevation,
                flame.y,
            ).multiplyScalar(CM),
            color: FLAME_COLOR,
            size: FLAME_SIZE,
            isSteady: false,
            isFlickering: true,
        });
    }

    return {
        object: group,
        colliders: TREES.map(({ x, y }) => ({
            x: x * CM,
            z: y * CM,
            halfWidth: (TREE_FOOTPRINT / 2) * CM,
            halfDepth: (TREE_FOOTPRINT / 2) * CM,
            cos: 1,
            sin: 0,
            top: Infinity,
        })),
        twinkles,
        lights: TREES.map(({ x, y }) => {
            const light = new THREE.PointLight(
                TREE_LIGHT_COLOR,
                TREE_LIGHT_INTENSITY,
                TREE_LIGHT_REACH,
                2,
            );
            light.position.set(x * CM, TREE_LIGHT_HEIGHT, y * CM);
            light.shadow.camera.near = TREE_SHADOW_NEAR;

            return light;
        }),
    };
}

/**
 * The tree: a stand, a trunk and tiers of branches with ragged, drooping
 * edges, baubles on the tiers, lights spiralling up round them and a star on
 * top. Baubles go in `balls`, lights and the star's glow in `twinkles`.
 */
function tree(
    at: TreeSpot,
    random: () => number,
    balls: Ball[],
    twinkles: Twinkle[],
): THREE.Mesh[] {
    const tiers = Array.from({ length: TIERS }, (_, i) => ({
        base: LOWEST_TIER + i * TIER_STEP,
        radius: WIDEST_TIER * (1 - i * TIER_NARROWING),
    }));
    const top = tiers[TIERS - 1].base + TIER_HEIGHT;

    const branches = new THREE.Mesh(
        mergeGeometries(
            tiers.map(({ base, radius }, i) =>
                raggedCone(radius, base, random, NEEDLES[i % NEEDLES.length]),
            ),
        ),
        new THREE.MeshLambertMaterial({
            vertexColors: true,
            flatShading: true,
            // Looking up from close by, you see under the tiers.
            side: THREE.DoubleSide,
        }),
    );
    branches.position.set(at.x, 0, at.y);

    const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(
            STAND_RADIUS,
            STAND_RADIUS * 0.85,
            STAND_HEIGHT,
            20,
        ).translate(0, STAND_HEIGHT / 2, 0),
        new THREE.MeshStandardMaterial({
            color: STAND_COLOR,
            roughness: 0.5,
        }),
    );
    stand.position.copy(branches.position);

    const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(5, 7, TRUNK_HEIGHT, 8).translate(
            0,
            STAND_HEIGHT + TRUNK_HEIGHT / 2 - 10,
            0,
        ),
        new THREE.MeshLambertMaterial({ color: TRUNK_COLOR }),
    );
    trunk.position.copy(branches.position);

    // The tree's outline: how far out its branches reach at a height.
    const reachAt = (height: number): number =>
        Math.max(
            0,
            ...tiers
                .filter(
                    ({ base }) =>
                        height >= base && height <= base + TIER_HEIGHT,
                )
                .map(
                    ({ base, radius }) =>
                        radius * (1 - (height - base) / TIER_HEIGHT),
                ),
        );

    // Baubles hang on the lower part of each tier, the part not under the next.
    for (let i = 0; i < TREE_BAUBLES; i++) {
        const { base } = tiers[i % TIERS];
        const height = base + TIER_HEIGHT * (0.05 + random() * 0.5) - 3;
        const angle = random() * Math.PI * 2;
        const out = reachAt(height) + 1;
        balls.push({
            at: new THREE.Vector3(
                at.x + Math.cos(angle) * out,
                height,
                at.y + Math.sin(angle) * out,
            ),
            size: TREE_BAUBLE_SIZE * (0.8 + random() * 0.5),
            color: BAUBLE_COLOURS[Math.floor(random() * BAUBLE_COLOURS.length)],
        });
    }

    for (let i = 0; i < TREE_LIGHTS; i++) {
        const along = i / (TREE_LIGHTS - 1);
        const height = THREE.MathUtils.lerp(LOWEST_TIER + 8, top - 12, along);
        const angle = along * TREE_LIGHT_TURNS * Math.PI * 2;
        const out = reachAt(height) + 2;
        twinkles.push({
            at: new THREE.Vector3(
                at.x + Math.cos(angle) * out,
                height,
                at.y + Math.sin(angle) * out,
            ).multiplyScalar(CM),
            color: TREE_LIGHT_COLOURS[i % TREE_LIGHT_COLOURS.length],
            size: TREE_LIGHT_SIZE,
            isSteady: false,
        });
    }

    const starHeight = top + 8;
    // Two stars crossed, so it is one from every side.
    const starShape = star(13, 5.5);
    const star3d = new THREE.ExtrudeGeometry(starShape, {
        depth: 2,
        bevelEnabled: true,
        bevelThickness: 1,
        bevelSize: 1,
        bevelSegments: 1,
    }).translate(0, 0, -1);
    const starMesh = new THREE.Mesh(
        mergeGeometries([star3d, star3d.clone().rotateY(Math.PI / 2)]),
        new THREE.MeshBasicMaterial({ color: STAR_COLOR }),
    );
    starMesh.position.set(at.x, starHeight, at.y);
    twinkles.push({
        at: new THREE.Vector3(at.x, starHeight, at.y).multiplyScalar(CM),
        color: STAR_GLOW,
        size: STAR_GLOW_SIZE,
        isSteady: true,
    });

    return [stand, trunk, branches, starMesh];
}

/**
 * One tier of the tree: a cone standing on `base`, its surface tousled and
 * its bottom edge drooping between the branches' tips, so it isn't smooth.
 */
function raggedCone(
    radius: number,
    base: number,
    random: () => number,
    needles: number,
): THREE.BufferGeometry {
    const segments = 14;
    const cone = new THREE.ConeGeometry(radius, TIER_HEIGHT, segments, 3, true)
        .translate(0, base + TIER_HEIGHT / 2, 0)
        .toNonIndexed();
    const positions = cone.getAttribute('position');
    const point = new THREE.Vector3();
    // Shifts by the place, so the seam's twin corners move as one.
    const nudges = new Map<string, [number, number]>();

    for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i);
        const key = `${point.x.toFixed(2)},${point.y.toFixed(2)},${point.z.toFixed(2)}`;

        if (!nudges.has(key)) {
            // The cone's own angle round, from +z towards +x.
            const angle = Math.atan2(point.x, point.z);
            const isRim = Math.abs(point.y - base) < 0.01;
            // Tips stick out at every other corner of the rim, droop between.
            const corner = Math.round((angle / (Math.PI * 2)) * segments);
            const tip = ((corner % 2) + 2) % 2;
            nudges.set(key, [
                1 + (random() - 0.5) * 0.16 + (isRim ? tip * 0.08 : 0),
                isRim ? -(1 - tip) * 7 - random() * 3 : (random() - 0.5) * 4,
            ]);
        }

        const [out, up] = nudges.get(key)!;
        positions.setXYZ(i, point.x * out, point.y + up, point.z * out);
    }

    const color = new THREE.Color(needles);
    const colors: number[] = [];

    // A shade of green per face.
    for (let i = 0; i < positions.count; i += 3) {
        const shade = 0.85 + random() * 0.3;

        for (let corner = 0; corner < 3; corner++) {
            colors.push(color.r * shade, color.g * shade, color.b * shade);
        }
    }

    cone.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    cone.deleteAttribute('uv');
    cone.computeVertexNormals();

    return cone;
}

/** A five-pointed star, flat, pointing up. */
function star(outer: number, inner: number): THREE.Shape {
    const shape = new THREE.Shape();

    for (let i = 0; i <= 10; i++) {
        const radius = i % 2 === 0 ? outer : inner;
        const angle = Math.PI / 2 + (i * Math.PI) / 5;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;

        if (i === 0) {
            shape.moveTo(x, y);
        } else {
            shape.lineTo(x, y);
        }
    }

    return shape;
}

/** Presents round the foot of the tree, each turned its own way. */
function presentsUnderTree(at: TreeSpot, random: () => number): Present[] {
    return PRESENTS.map(([width, depth, height], i) => {
        const angle =
            (i / PRESENTS.length) * Math.PI * 2 + (random() - 0.5) * 0.4;
        const out =
            STAND_RADIUS + 12 + Math.max(width, depth) / 2 + random() * 12;

        return {
            x: at.x + Math.cos(angle) * out,
            y: at.y + Math.sin(angle) * out,
            elevation: 0,
            width,
            depth,
            height,
            angle: random() * Math.PI,
        };
    });
}

/**
 * A garland's run: hung from `start` along `along` for `length` (cm), between
 * this many hooks, sagging this far between them, this thick, facing `out`.
 */
type GarlandRun = {
    start: THREE.Vector3;
    along: THREE.Vector3;
    out: THREE.Vector3;
    length: number;
    hooks: number;
    sag: number;
    thickness: number;
    /** A red bow on each hook, as on a garland hung on a wall. */
    hasBows: boolean;
};

/** A garland along each shelf over the bar, at its front edge. */
function shelfGarlands(home: Home): GarlandRun[] {
    return home.pieces
        .filter((piece) => piece.isVisible && SHELF.test(piece.name))
        .map((shelf) =>
            alongTheFront(
                shelf,
                shelf.elevation + shelf.height,
                GARLAND_HOOKS,
                GARLAND_SAG,
            ),
        );
}

/**
 * Garlands along both edges of a few boards of each open shelving unit, the
 * top one and one halfway up, so they show from either side.
 */
function shelfUnitGarlands(home: Home): GarlandRun[] {
    return home.pieces
        .filter((piece) => piece.isVisible && SHELF_UNIT.test(piece.name))
        .flatMap((unit) => {
            const boards = shelfBoards(unit);

            return [boards[boards.length - 1], boards[SHELF_UNIT_MIDDLE_BOARD]]
                .filter((board) => board !== undefined)
                .flatMap(({ top }) =>
                    [1, -1].map((side) =>
                        alongTheFront(
                            unit,
                            top,
                            SHELF_UNIT_HOOKS,
                            SHELF_UNIT_SAG,
                            side,
                        ),
                    ),
                );
        });
}

/** Swags along the front of the bar counter, just under its top. */
function barGarlands(home: Home): GarlandRun[] {
    return home.pieces
        .filter((piece) => piece.isVisible && BAR.test(piece.name))
        .map((bar) =>
            alongTheFront(
                bar,
                bar.elevation + bar.height - BAR_BELOW_TOP,
                BAR_HOOKS,
                BAR_SAG,
            ),
        );
}

/**
 * A garland along a piece's front edge at a height, kept off its ends; or,
 * with `side` -1, along its back edge.
 */
function alongTheFront(
    piece: Piece,
    height: number,
    hookEvery: number,
    sag: number,
    side = 1,
): GarlandRun {
    const along = new THREE.Vector3(
        Math.cos(piece.angle),
        0,
        Math.sin(piece.angle),
    );
    // A piece's front faces (-sin, cos) on the plan.
    const out = new THREE.Vector3(-along.z * side, 0, along.x * side);
    const length = piece.width - SHELF_END * 2;

    return {
        start: new THREE.Vector3(piece.x, height, piece.y)
            .addScaledVector(out, piece.depth / 2 + GARLAND_THICKNESS)
            .addScaledVector(along, -length / 2),
        along,
        out,
        length,
        hooks: Math.max(1, Math.round(length / hookEvery)),
        sag,
        thickness: GARLAND_THICKNESS,
        hasBows: false,
    };
}

/** A swag over each door with a wreath: two loops hung under the wreath. */
function doorSwags(wreathPlaces: WreathPlace[]): GarlandRun[] {
    return wreathPlaces.map(({ at, angle, doorWidth }) => {
        const along = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
        const out = new THREE.Vector3(-along.z, 0, along.x);
        const length = doorWidth + DOOR_SWAG_WIDER;

        return {
            start: at
                .clone()
                .setY(at.y - DOOR_SWAG_BELOW_WREATH)
                .addScaledVector(out, GARLAND_THICKNESS)
                .addScaledVector(along, -length / 2),
            along,
            out,
            length,
            hooks: 2,
            sag: DOOR_SWAG_SAG,
            thickness: GARLAND_THICKNESS,
            hasBows: false,
        };
    });
}

/** Whether a plan point lies inside the bounds of the office's walls. */
function isIndoorsOf(walls: Wall[]): (x: number, y: number) => boolean {
    const [minX, maxX, minY, maxY] = planBounds(walls);

    return (x, y) => x > minX && x < maxX && y > minY && y < maxY;
}

/**
 * Full garlands high on a few of the longest walls inside, on the face that
 * looks into the office, with a bow on each hook.
 */
function wallGarlands(home: Home, random: () => number): GarlandRun[] {
    const isIndoors = isIndoorsOf(home.walls);
    const runs: Array<GarlandRun & { order: number }> = [];

    for (const wall of home.walls) {
        const length = Math.hypot(
            wall.xEnd - wall.xStart,
            wall.yEnd - wall.yStart,
        );
        const span = length - WALL_GARLAND_CORNER * 2;

        if (span < WALL_GARLAND_SHORTEST || Math.abs(wall.arcExtent) > 1e-3) {
            continue;
        }

        const along = new THREE.Vector3(
            (wall.xEnd - wall.xStart) / length,
            0,
            (wall.yEnd - wall.yStart) / length,
        );

        for (const side of [1, -1]) {
            const out = new THREE.Vector3(along.z * side, 0, -along.x * side);
            const middle = new THREE.Vector3(
                (wall.xStart + wall.xEnd) / 2,
                wall.height - WALL_GARLAND_DROP,
                (wall.yStart + wall.yEnd) / 2,
            ).addScaledVector(out, wall.thickness / 2 + WALL_GARLAND_THICKNESS);
            const ahead = middle.clone().addScaledVector(out, wall.thickness);

            if (!isIndoors(ahead.x, ahead.z)) {
                continue;
            }

            runs.push({
                start: middle.addScaledVector(along, -span / 2),
                along,
                out,
                length: span,
                hooks: Math.max(1, Math.round(span / WALL_GARLAND_HOOKS)),
                sag: WALL_GARLAND_SAG,
                thickness: WALL_GARLAND_THICKNESS,
                hasBows: true,
                order: random(),
            });
        }
    }

    // A few, chosen at random but the same every time.
    return runs
        .sort((first, second) => first.order - second.order)
        .slice(0, WALL_GARLANDS);
}

/**
 * The garlands: tousled pine sagging between their hooks, a bauble hanging
 * at the bottom of every sag (into `balls`), and a bow on each hook of a
 * garland that has them. All the pine is one mesh, all the bows another.
 */
function garlands(
    runs: GarlandRun[],
    random: () => number,
    balls: Ball[],
): THREE.Mesh[] {
    const bowPlaces: THREE.Matrix4[] = [];
    const upright = new THREE.Vector3(0, 1, 0);
    const pine = runs.map((run) => {
        const { start, along, length, hooks, sag, thickness } = run;
        const steps = hooks * 8;
        const points: THREE.Vector3[] = [];

        for (let i = 0; i <= steps; i++) {
            const between = ((i / steps) * hooks) % 1;
            points.push(
                start
                    .clone()
                    .addScaledVector(along, (i / steps) * length)
                    .setY(start.y - sag * 4 * between * (1 - between)),
            );
        }

        for (let hook = 0; hook < hooks; hook++) {
            balls.push({
                at: start
                    .clone()
                    .addScaledVector(along, ((hook + 0.5) / hooks) * length)
                    .setY(start.y - sag - GARLAND_BAUBLE_SIZE * 1.6),
                size: GARLAND_BAUBLE_SIZE,
                color: BAUBLE_COLOURS[
                    Math.floor(random() * BAUBLE_COLOURS.length)
                ],
            });
        }

        if (run.hasBows) {
            const facing = new THREE.Quaternion().setFromAxisAngle(
                upright,
                Math.atan2(run.out.x, run.out.z),
            );

            for (let hook = 0; hook <= hooks; hook++) {
                bowPlaces.push(
                    new THREE.Matrix4().compose(
                        start
                            .clone()
                            .addScaledVector(along, (hook / hooks) * length),
                        facing,
                        new THREE.Vector3(1, 1, 1),
                    ),
                );
            }
        }

        return tousled(
            new THREE.TubeGeometry(
                new THREE.CatmullRomCurve3(points),
                steps * 3,
                thickness,
                6,
            ),
            thickness * 0.35,
            random,
        );
    });

    const meshes: THREE.Mesh[] = [
        new THREE.Mesh(
            mergeGeometries(pine),
            new THREE.MeshLambertMaterial({
                color: GARLAND_COLOR,
                flatShading: true,
            }),
        ),
    ];

    if (bowPlaces.length > 0) {
        const bows = new THREE.InstancedMesh(
            bowGeometry(0, WALL_GARLAND_THICKNESS),
            new THREE.MeshStandardMaterial({
                color: BOW_COLOR,
                roughness: 0.45,
            }),
            bowPlaces.length,
        );
        bowPlaces.forEach((place, i) => bows.setMatrixAt(i, place));
        bows.computeBoundingSphere();
        meshes.push(bows);
    }

    return meshes;
}

/**
 * Where a wreath hangs, its middle, the way it faces (plan radians), and the
 * width of its door, for the swag under it.
 */
type WreathPlace = { at: THREE.Vector3; angle: number; doorWidth: number };

/**
 * A wreath on the wall over each door, on each side that is indoors, where
 * the wall is tall enough above the door to hold it.
 */
function wreathsOverDoors(home: Home, doors: Piece[]): WreathPlace[] {
    const isIndoors = isIndoorsOf(home.walls);
    const places: WreathPlace[] = [];

    for (const door of doors) {
        const wall = wallOf(door, home.walls);
        const height = door.elevation + door.height + WREATH_ABOVE_DOOR;

        if (!wall || wall.height < height + WREATH_HEADROOM) {
            continue;
        }

        for (const side of [1, -1]) {
            const out = (wall.thickness / 2 + OFF_THE_WALL) * side;
            const x = door.x - Math.sin(door.angle) * out;
            const y = door.y + Math.cos(door.angle) * out;

            if (
                !isIndoors(
                    x - Math.sin(door.angle) * out,
                    y + Math.cos(door.angle) * out,
                )
            ) {
                continue;
            }

            places.push({
                at: new THREE.Vector3(x, height, y),
                angle: side > 0 ? door.angle : door.angle + Math.PI,
                doorWidth: door.width,
            });
        }
    }

    return places;
}

/** The straight wall a door is in: the one its middle lies on. */
function wallOf(door: Piece, walls: Wall[]): Wall | null {
    let nearest: Wall | null = null;
    let nearestDistance = Infinity;

    for (const wall of walls) {
        if (Math.abs(wall.arcExtent) > 1e-3) {
            continue;
        }

        const distance = segmentDistance(
            [door.x, door.y],
            [wall.xStart, wall.yStart],
            [wall.xEnd, wall.yEnd],
        );

        if (distance < nearestDistance) {
            nearest = wall;
            nearestDistance = distance;
        }
    }

    return nearest && nearestDistance < nearest.thickness / 2 + 5
        ? nearest
        : null;
}

/**
 * Wreaths, each a tousled ring of green with red berries (into `balls`) and
 * a red bow at the bottom: the rings one instanced mesh, the bows another.
 */
function wreaths(
    places: WreathPlace[],
    random: () => number,
    balls: Ball[],
): THREE.InstancedMesh[] {
    const rings = new THREE.InstancedMesh(
        tousled(
            new THREE.TorusGeometry(WREATH_RADIUS, WREATH_THICKNESS, 6, 22),
            WREATH_THICKNESS * 0.3,
            random,
        ),
        new THREE.MeshLambertMaterial({
            color: WREATH_COLOR,
            flatShading: true,
        }),
        places.length,
    );
    const bows = new THREE.InstancedMesh(
        bowGeometry(),
        new THREE.MeshStandardMaterial({ color: BOW_COLOR, roughness: 0.45 }),
        places.length,
    );
    const place = new THREE.Object3D();

    places.forEach(({ at, angle }, i) => {
        place.position.copy(at);
        place.rotation.y = -angle;
        place.updateMatrix();
        rings.setMatrixAt(i, place.matrix);
        bows.setMatrixAt(i, place.matrix);

        // Berries in clumps round the ring's front, clear of the bow.
        for (let j = 0; j < WREATH_BERRIES; j++) {
            const round =
                -Math.PI / 2 +
                ((j + 0.7) / (WREATH_BERRIES + 0.4)) * Math.PI * 2;
            balls.push({
                at: new THREE.Vector3(
                    Math.cos(round) * WREATH_RADIUS,
                    Math.sin(round) * WREATH_RADIUS,
                    WREATH_THICKNESS * 0.8,
                ).applyMatrix4(place.matrix),
                size: 1.8,
                color: BERRY_COLOR,
            });
        }
    });

    for (const mesh of [rings, bows]) {
        mesh.computeBoundingSphere();
    }

    return [rings, bows];
}

/**
 * A bow, two loops, a knot and two tails, with its knot this high (cm) and
 * this far forward: by default, at the bottom of a wreath.
 */
function bowGeometry(
    bottom = -WREATH_RADIUS,
    front = WREATH_THICKNESS,
): THREE.BufferGeometry {
    const loop = (side: number): THREE.BufferGeometry =>
        new THREE.SphereGeometry(5, 10, 6)
            .scale(1, 0.6, 0.4)
            .rotateZ(side * 0.35)
            .translate(side * 5, bottom + 1, front);
    const tail = (side: number): THREE.BufferGeometry =>
        new THREE.BoxGeometry(2.6, 11, 0.8)
            .rotateZ(side * 0.3)
            .translate(side * 3, bottom - 6, front - 0.5);

    return mergeGeometries([
        loop(1),
        loop(-1),
        new THREE.SphereGeometry(2.6, 8, 6).translate(0, bottom, front + 0.5),
        tail(1),
        tail(-1),
    ]);
}

/** Every bauble and berry: one instanced mesh of shiny balls. */
function baubles(balls: Ball[]): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(
        new THREE.SphereGeometry(1, 14, 10),
        // Glassy and metallic, to catch the warm room in them.
        new THREE.MeshStandardMaterial({ roughness: 0.18, metalness: 0.6 }),
        balls.length,
    );
    const place = new THREE.Object3D();
    const color = new THREE.Color();

    balls.forEach(({ at, size, color: hex }, i) => {
        place.position.copy(at);
        place.scale.setScalar(size);
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
        mesh.setColorAt(i, color.set(hex));
    });
    mesh.computeBoundingSphere();

    return mesh;
}

/**
 * Shakes a geometry's corners about by up to `by`, the same at every place
 * so its seams stay closed, for the look of sprigs instead of a smooth tube.
 */
function tousled(
    geometry: THREE.BufferGeometry,
    by: number,
    random: () => number,
): THREE.BufferGeometry {
    const positions = geometry.getAttribute('position');
    const point = new THREE.Vector3();
    const shifts = new Map<string, THREE.Vector3>();

    for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i);
        const key = `${point.x.toFixed(1)},${point.y.toFixed(1)},${point.z.toFixed(1)}`;

        if (!shifts.has(key)) {
            shifts.set(
                key,
                new THREE.Vector3(
                    random() - 0.5,
                    random() - 0.5,
                    random() - 0.5,
                ).multiplyScalar(by * 2),
            );
        }

        point.add(shifts.get(key)!);
        positions.setXYZ(i, point.x, point.y, point.z);
    }

    geometry.deleteAttribute('uv');
    geometry.computeVertexNormals();

    return geometry;
}

/**
 * A Santa hat on the shiba's head, sat on its crown between the ears. The
 * head hangs on the wall with its back to it, facing the way the piece does.
 */
function hatsOnShibas(home: Home): Toy[] {
    return home.pieces
        .filter((piece) => piece.isVisible && SHIBA.test(piece.name))
        .map((head) => {
            // From the head's middle towards the wall behind it.
            const back = head.depth * (0.5 - SHIBA_CROWN_OUT);

            return {
                kind: 'santaHat',
                x: head.x + Math.sin(head.angle) * back,
                y: head.y - Math.cos(head.angle) * back,
                elevation: head.elevation + head.height * SHIBA_CROWN_UP,
                angle: head.angle,
                scale: head.width * SHIBA_HAT_SIZE,
                tilt: SHIBA_HAT_TILT,
            };
        });
}

/**
 * The candles' light on what they stand on: a soft warm pool round each, no
 * real light (which would cost on every pixel) but a glow added onto the
 * table or shelf, as large as fits on it. All of them one draw call.
 */
function candleLight(pools: Scattered['candleLight']): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
            map: softPool(),
            color: new THREE.Color(CANDLE_LIGHT_COLOR).multiplyScalar(
                CANDLE_LIGHT_STRENGTH,
            ),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            fog: false,
        }),
        pools.length,
    );
    const place = new THREE.Object3D();

    pools.forEach(({ x, y, elevation, reach }, i) => {
        place.position.set(x, elevation + CANDLE_LIGHT_LIFT, y);
        place.scale.setScalar(Math.max(Math.min(reach, CANDLE_LIGHT_REACH), 1));
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
    });
    mesh.computeBoundingSphere();
    // Drawn after what it lies on.
    mesh.renderOrder = 1;

    return mesh;
}

/** A round pool of light: bright in the middle, fading to nothing at its edge. */
function softPool(): THREE.CanvasTexture {
    const size = 64;
    const { canvas, context } = canvas2d(size, size);
    const pool = context.createRadialGradient(
        size / 2,
        size / 2,
        0,
        size / 2,
        size / 2,
        size / 2,
    );
    pool.addColorStop(0, 'rgba(255, 255, 255, 1)');
    pool.addColorStop(0.25, 'rgba(255, 255, 255, 0.55)');
    pool.addColorStop(0.6, 'rgba(255, 255, 255, 0.15)');
    pool.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = pool;
    context.fillRect(0, 0, size, size);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    return texture;
}
