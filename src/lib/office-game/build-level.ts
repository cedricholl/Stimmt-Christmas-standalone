import * as THREE from 'three';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { strFromU8 } from 'three/examples/jsm/libs/fflate.module.js';
import {
    buildCeiling,
    concreteMaterial,
    corners,
    isEnclosed,
    isInside,
    PANEL_DROP,
    planBounds,
    segmentDistance,
} from './ceiling';
import { buildAcoustics } from './acoustics';
import { buildCity } from './city';
import { buildDarts } from './darts';
import type { Darts } from './darts';
import { buildDecorations, SHIBA } from './decorations';
import { buildElfHats, elfHatsKeepClear } from './elf-hats';
import type { ElfHats } from './elf-hats';
import { buildFairyLights } from './fairy-lights';
import type { Bulb } from './fairy-lights';
import { buildNature } from './nature';
import type { Area, TopOf } from './scatter';
import {
    buildSecretPassage,
    cutSecretPassage,
    passageBooth,
    passageKeepClear,
} from './secret-passage';
import type { SecretPassage } from './secret-passage';
import { findModel } from './sh3d';
import { buildSky, MOON_DIRECTION } from './sky';
import { buildSnow } from './snow';
import { buildStreets } from './streets';
import type { Home, Piece, Room, Wall, ZipFiles } from './sh3d';

/** Sweet Home 3D works in centimetres, the scene in metres. */
const CM = 0.01;

/** Straight pieces a curved wall is made of. */
const ARC_PIECES = 16;

/** Walls and floors Sweet Home 3D leaves uncoloured. */
const WALL_COLOR = 0xe2e0da;
const FLOOR_COLOR = 0xa8aaa8;
const CEILING_COLOR = 0xd4d2cc;
/** Snow on the ground under a winter night sky. */
const GROUND_COLOR = 0xb4bfcf;
const SKY_COLOR = 0x0b1328;
const LAMP_COLOR = 0xffb46b;
/** Where the night starts to hide things, and where it hides them (m). */
const FOG_FROM = 70;
const FOG_TO = 230;
/** The snowy ground's size (m): beyond the furthest buildings. */
const GROUND_SIZE = 600;
/** The office is on the third floor: the street is this far (m) below. */
const STREET_DEPTH = 10;
/** Lamps with a real light, the rest are only models: see `ROW_LIGHTS` in ceiling.ts. */
const MAX_LAMPS = 2;

/** Door model parts that only fill the hole in the wall round the leaf. */
const RECESS = /^(gap|shelf)$/i;
/** Door model parts that stay in the wall when the leaf swings. */
const FRAME = /^frame$/i;
/**
 * Booths you walk into (by name), and how thick their roof is (cm): the walls
 * round one and its door keep you in, not the booth itself, and its roof is
 * the ceiling inside.
 */
const BOOTH = /belhokje|phone booth/i;
const BOOTH_ROOF = 4;
/** The booth model's back panel, by material name: see secret-passage.ts. */
const BOOTH_PANEL = 'panel';
/** Mirrors (by name), and their glass (by material name) that reflects. */
const MIRROR = /spiegel|mirror/i;
const MIRROR_GLASS = /mirror|spiegel/i;
/**
 * A mirror's tint, as real mirror glass takes a little of the light, and how
 * far (cm) in front of the model's glass the reflection is drawn.
 */
const MIRROR_TINT = 0xd9dddd;
const MIRROR_LIFT = 0.15;

/** Door model parts that show which side opens. */
const HANDLE = /handle|lever/i;
/**
 * A door with handles either side of its middle, each within this share of
 * its width from it, is a double door: two leaves meeting there.
 */
const DOUBLE_DOOR_HANDLES = 0.25;
/** A lamp model's lit parts, by material name: where its bulbs glow. */
const BULB = /bulb|glow|filament|globe/i;
/** Lit parts closer (m) than this are one bulb. */
const BULB_GAP = 0.05;
/** Doors kept shut: the emergency exit leads out of the building. */
const LOCKED = /nooddeur|emergency/i;
/** Curtains hang in front of a wall with windows in it, not across a gap. */
const CURTAIN = /gordijn|curtain/i;
/**
 * The dartboard you can throw at, and the mat in front of it, at whose far
 * end you throw from, this far (cm) in from its end (by name).
 */
const DARTBOARD = /dartbo(a)?rd/i;
const DART_MAT = /dart ?mat/i;
const LINE_INSET = 20;
/** Kept free of toys (cm) round the floor from the board to the line. */
const DART_LANE_CLEARANCE = 30;
const CURTAIN_PANE = 180;
const CURTAIN_MULLION = 15;
const CURTAIN_OPACITY = 0.7;
/** The way in, where you start; and how far (cm) inside it you stand. */
const ENTRANCE = /glazen deur|ingang|entree|entrance/i;
const ENTRANCE_STEP = 100;
/** How much of what's behind it glass hides: 1 is none shows through. */
const GLASS_OPACITY = 0.15;
/** Rugs lie this high (cm), so they don't flicker against the floor. */
const RUG_LIFT = 0.5;
/**
 * Shadow maps: texels across, for a spot light, each of a point light's six
 * faces, and the moon's over the whole building; and how far (m) the near
 * edge of a spot light's view starts. Their edges are hard (see
 * shadow-filter.ts).
 */
const SHADOW_MAP_SIZE = 2048;
const POINT_SHADOW_MAP_SIZE = 512;
const MOON_SHADOW_MAP_SIZE = 4096;
const SHADOW_NEAR = 0.1;
/** Pushes a shadow off the surface it falls on, so that doesn't shade itself. */
const SHADOW_BIAS = -0.0005;
const MOON_SHADOW_BIAS = -0.0001;
const SHADOW_NORMAL_BIAS = 0.02;
/**
 * The moonlight: from the moon's side of the sky, in the north, but from
 * this high (radians), steeper than the moon hangs. From as low as the moon
 * it came in flat, right across the office, throwing the windows onto the
 * far walls: shadows running sideways, at odds with the lamps', which fall
 * down. From this high its cool light falls on the floor and the desks by
 * the windows, under the blinds, and its shadows fall the way the lamps' do.
 * Its colour, and how bright it is.
 */
const MOONLIGHT_HEIGHT = THREE.MathUtils.degToRad(35);
const MOONLIGHT_FROM = new THREE.Vector3(MOON_DIRECTION.x, 0, MOON_DIRECTION.z)
    .normalize()
    .multiplyScalar(Math.cos(MOONLIGHT_HEIGHT))
    .setY(Math.sin(MOONLIGHT_HEIGHT));
const MOON_COLOR = 0x9fb4ff;
const MOON_INTENSITY = 0.6;
/** How many standing lamps (beside `MAX_LAMPS` hanging ones) light up. */
const MAX_STANDING_LAMPS = 1;
/**
 * A standing lamp's shade reaches this far (m) round its light: its shadows
 * start past it, or the shade would hide the light it's round.
 */
const LAMP_SHADE = 0.3;

/** The body's height range: anything in it is something you bump into. */
const BODY_BOTTOM = 15;
const BODY_TOP = 180;
/**
 * How much room (cm) you need over something to stand up on it: from your
 * feet to the top of your head.
 */
const STANDING_ROOM = 175;

/**
 * Something you can't walk through, seen from above: a rectangle centred on
 * (x, z) and turned by an angle, in metres.
 */
export type Collider = {
    x: number;
    z: number;
    halfWidth: number;
    halfDepth: number;
    cos: number;
    sin: number;
    /**
     * How high it reaches (m), so what you stand on when you jump on it.
     * Infinity for what you can't get on top of: walls, doors, and what's too
     * near the ceiling to stand up on.
     */
    top: number;
};

/** A door that swings open on its hinge when you come near. */
export type Door = {
    x: number;
    z: number;
    cos: number;
    sin: number;
    swing: THREE.Object3D;
    /** +1 or -1: the side of the door (along its width) the hinge is on. */
    hingeSide: number;
    /** The leaf's width, in metres. */
    width: number;
    /** How far it has swung, in radians either way; 0 is shut. */
    angle: number;
    /** How fast it swings, in radians per second. */
    speed: number;
    /** Clicked shut: it stays put until you push it. */
    isLatched: boolean;
    /** Seconds since you were last near it. */
    leftAlone: number;
};

export type Level = {
    scene: THREE.Scene;
    colliders: Collider[];
    doors: Door[];
    start: { x: number; z: number; rotationY: number };
    /** How high (m) the ceiling is over (x, z): what your head bumps into. */
    ceilingOver: (x: number, z: number) => number;
    /** How far (m) (x, z) is from the nearest glass window or door. */
    distanceToWindow: (x: number, z: number) => number;
    /**
     * How big (m) the space round (x, z) sounds: how far off its walls are
     * on average, looking all round.
     */
    roomSizeAt: (x: number, z: number) => number;
    /** Whether a wall stands between (x, z) and (toX, toZ), in metres. */
    isWallBetween: (x: number, z: number, toX: number, toZ: number) => boolean;
    /**
     * The mirrors that really reflect: each draws the office again, as seen
     * in it, whenever it is on screen and switched on.
     */
    mirrors: Reflector[];
    /** The door in the phone booth's back, if the plan has the booth. */
    secretPassage: SecretPassage | null;
    /** The elf hats to find, one of them in the room behind that door. */
    elfHats: ElfHats;
    /** The shiba's head on the wall, to click; if the plan has it. */
    shibaHead: THREE.Object3D | null;
    /** The darts, and the board to throw them at; if the plan has it. */
    darts: Darts | null;
    /**
     * Moves on what moves by itself, the snow, clouds and twinkling lights,
     * by this many seconds.
     */
    update: (seconds: number) => void;
    dispose: () => void;
};

/**
 * Where (m, x and z) you throw at the `board` from: the end of the `mat`
 * furthest from it, a little in from its edge.
 */
function throwingLine(mat: Piece, board: Piece): THREE.Vector2 {
    // Along the mat's long side: its depth (front to back), or its width.
    const isDeep = mat.depth >= mat.width;
    const along = isDeep
        ? new THREE.Vector2(-Math.sin(mat.angle), Math.cos(mat.angle))
        : new THREE.Vector2(Math.cos(mat.angle), Math.sin(mat.angle));
    const reach = (isDeep ? mat.depth : mat.width) / 2 - LINE_INSET;
    const [end] = [-1, 1]
        .map((side) =>
            new THREE.Vector2(mat.x, mat.y).addScaledVector(
                along,
                side * reach,
            ),
        )
        .sort(
            (first, second) =>
                second.distanceTo(new THREE.Vector2(board.x, board.y)) -
                first.distanceTo(new THREE.Vector2(board.x, board.y)),
        );

    return end.multiplyScalar(CM);
}

/**
 * The floor from the `board` to where you throw from at the end of the
 * `mat`, on the plan: kept free of toys, so none lies where you stand or in a
 * dart's way.
 */
function dartLane(mat: Piece, board: Piece): Area {
    const line = throwingLine(mat, board).divideScalar(CM);
    const along = line.clone().sub(new THREE.Vector2(board.x, board.y));
    const length = along.length();
    along.normalize();

    return {
        x: (board.x + line.x) / 2,
        y: (board.y + line.y) / 2,
        halfWidth: length / 2 + DART_LANE_CLEARANCE,
        halfDepth: Math.min(mat.width, mat.depth) / 2 + DART_LANE_CLEARANCE,
        cos: along.x,
        sin: along.y,
    };
}

/**
 * A model centred on the origin, its size, and which side of it (along x) its
 * handle is on: -1, 1, or 0 when it has none.
 */
type LoadedModel = {
    object: THREE.Object3D;
    size: THREE.Vector3;
    handleSide: number;
    /** Whether any of it is glass, which shines back the lights. */
    hasGlass: boolean;
};

export function buildLevel(plan: Home): Level {
    const home = cutSecretPassage(hangCurtainsInFrontOfWalls(plan));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(SKY_COLOR);
    // The town fades into the night instead of stopping where the view ends.
    scene.fog = new THREE.Fog(SKY_COLOR, FOG_FROM, FOG_TO);

    const colliders: Collider[] = [];
    const doors: Door[] = [];
    const hinges: Array<{ piece: Piece; door: Door }> = [];
    const placed: Array<{ piece: Piece; object: THREE.Object3D }> = [];
    const blobUrls: string[] = [];
    const models = new Map<string, LoadedModel | null>();
    const windowPanes: Piece[] = [];
    const mirrors: Reflector[] = [];
    const lampBulbs: Bulb[] = [];
    const ceilingOver = ceilingsOf(home);
    const booth = passageBooth(home);
    let boothPanel: THREE.Material | null = null;

    scene.add(buildWalls(home, colliders));

    addFloorsAndCeilings(scene, home);
    const ceiling = buildCeiling(home);
    scene.add(ceiling.object);
    addLights(scene, home);

    // The town is kept out of the shadows: it has no lights of its own, and
    // the moon lights all of it.
    const town = [
        buildCity(home, STREET_DEPTH),
        buildStreets(home, STREET_DEPTH),
        buildNature(STREET_DEPTH),
    ];
    scene.add(...town);
    town.forEach(lightOnlyByMoonAndSky);

    const snow = buildSnow(home, STREET_DEPTH);
    const sky = buildSky(home);
    scene.add(snow.object, sky.object);

    const loadModel = (path: string): LoadedModel | null => {
        if (!models.has(path)) {
            models.set(path, readModel(home.files, path, blobUrls));
        }

        return models.get(path) ?? null;
    };

    for (const piece of home.pieces) {
        if (!piece.isVisible || !piece.model) {
            continue;
        }

        const model = loadModel(piece.model);

        if (!model) {
            continue;
        }

        if (isDoor(piece)) {
            for (const door of hangDoor(scene, model, piece)) {
                doors.push(door);
                hinges.push({ piece, door });
            }

            continue;
        }

        let shown = model;

        // The booth's back is built again, with the passage's door in it.
        if (piece === booth) {
            const triangles = trianglesOf(model.object);
            boothPanel =
                triangles.find(({ material }) => material.name === BOOTH_PANEL)
                    ?.material ?? null;

            if (boothPanel) {
                shown = keepTriangles(
                    model,
                    triangles.map(({ material }) => material.name !== BOOTH_PANEL),
                );
            }
        }

        const object = placeModel(shown, piece);
        scene.add(object);
        placed.push({ piece, object });

        if (MIRROR.test(piece.name)) {
            const mirror = hangMirror(model, piece);

            if (mirror) {
                mirrors.push(mirror);
            }
        }

        if (isLamp(piece)) {
            lampBulbs.push(...bulbsOf(object));
        }

        if (piece.isDoorOrWindow && model.hasGlass) {
            windowPanes.push(piece);
        }

        if (blocksTheWay(piece) && !isBooth(piece)) {
            const top = piece.elevation + piece.height;
            colliders.push(
                rectangle(
                    piece.x,
                    piece.y,
                    piece.width - 4,
                    Math.max(piece.depth, piece.isDoorOrWindow ? 10 : 0) - 4,
                    piece.angle,
                    // Where you'd not stand up on it, you can't get on it.
                    top + STANDING_ROOM <= ceilingOver(piece.x, piece.y)
                        ? top
                        : Infinity,
                ),
            );
        }
    }

    const secretPassage =
        booth && boothPanel ? buildSecretPassage(booth, boothPanel) : null;

    if (secretPassage) {
        scene.add(secretPassage.object);
    }

    const dartboard = placed.find(({ piece }) => DARTBOARD.test(piece.name));
    const dartMat = placed.find(({ piece }) => DART_MAT.test(piece.name));

    // A double door is one piece, with one wreath over it.
    const decorations = buildDecorations(
        home,
        [...new Set(hinges.map(({ piece }) => piece))],
        [
            ...passageKeepClear(home),
            ...elfHatsKeepClear(),
            ...(dartboard && dartMat
                ? [dartLane(dartMat.piece, dartboard.piece)]
                : []),
        ],
        topsOf(placed),
    );
    scene.add(decorations.object, ...decorations.lights);
    colliders.push(...decorations.colliders);

    const fairyLights = buildFairyLights(
        home,
        lampBulbs,
        ceiling.lightStrips,
        windowPanes,
        decorations.twinkles,
    );
    scene.add(fairyLights.object);
    castShadows(scene, [...town, snow.object, sky.object, fairyLights.object]);
    // A mirror throws no shadow: added after the shadows are handed out.
    mirrors.forEach((mirror) => scene.add(mirror.parent!));
    // The hats turn all the time: they throw no shadow, or every shadow would
    // be drawn again every frame.
    const elfHats = buildElfHats();
    scene.add(elfHats.object);

    // Numbers and signs fixed on a door swing with it: on a double door,
    // with the leaf they're on.
    scene.updateMatrixWorld(true);

    for (const fixture of placed) {
        const leaves = hinges.filter(({ piece }) =>
            isFixedOnDoor(fixture.piece, piece),
        );
        const distanceTo = ({ door }: { door: Door }): number =>
            Math.hypot(
                fixture.piece.x * CM - door.x,
                fixture.piece.y * CM - door.z,
            );
        const nearest = leaves.sort(
            (first, second) => distanceTo(first) - distanceTo(second),
        )[0];
        nearest?.door.swing.attach(fixture.object);
    }

    // Like the hats, the darts throw no shadow: they'd be drawn again as
    // one flies.
    const darts = dartboard
        ? buildDarts(
              dartboard.object,
              dartMat ? throwingLine(dartMat.piece, dartboard.piece) : null,
          )
        : null;

    if (darts) {
        scene.add(darts.object);
    }

    const shiba = placed.find(({ piece }) => SHIBA.test(piece.name));
    // Last, once nothing needs the pieces one by one any more (their tops,
    // their bulbs, what's fixed on a door). The shiba and the dartboard are
    // clicked and hit as themselves, so they stay as they are.
    instanceRepeatedFurniture(
        scene,
        placed
            .map(({ object }) => object)
            .filter(
                (object) =>
                    object.parent === scene &&
                    object !== dartboard?.object &&
                    object !== shiba?.object,
            ),
    );

    const acoustics = buildAcoustics(
        home.walls,
        home.pieces
            .filter((piece) => piece.isVisible && isBooth(piece))
            .map(corners),
    );

    return {
        scene,
        colliders,
        doors,
        start: startOf(home),
        ceilingOver: (x, z) => ceilingOver(x / CM, z / CM) * CM,
        // Asked every frame: a plain loop, with nothing made to throw away.
        distanceToWindow: (x, z) => {
            let nearest = Infinity;

            for (const pane of windowPanes) {
                nearest = Math.min(
                    nearest,
                    Math.max(
                        Math.hypot(x / CM - pane.x, z / CM - pane.y) -
                            pane.width / 2,
                        0,
                    ) * CM,
                );
            }

            return nearest;
        },
        roomSizeAt: acoustics.roomSizeAt,
        isWallBetween: acoustics.isWallBetween,
        mirrors,
        secretPassage,
        elfHats,
        shibaHead: shiba?.object ?? null,
        darts,
        update: (seconds) => {
            snow.fall(seconds);
            sky.drift(seconds);
            fairyLights.twinkle(seconds);
        },
        dispose: () => {
            mirrors.forEach((mirror) => mirror.dispose());
            darts?.dispose();
            disposeScene(scene);
            blobUrls.forEach((url) => URL.revokeObjectURL(url));
        },
    };
}

/**
 * Draws furniture that's in the office many times over (the desks, chairs and
 * monitors, the plants, blinds and radiators) as one instanced mesh per part,
 * rather than piece by piece: each piece is a few draw calls, and with
 * hundreds of them those cost far more than their triangles do. A part is
 * shared when the copies use the same geometry and materials, as every
 * unchanged copy of a model does. Left as they are: a part used once, one
 * that's see-through (drawn back to front, piece by piece), one on a
 * mirrored piece (instanced, it would be drawn inside out), and one with
 * anything hanging from it.
 */
function instanceRepeatedFurniture(
    scene: THREE.Scene,
    pieces: THREE.Object3D[],
): void {
    scene.updateMatrixWorld(true);
    const copiesOf = new Map<string, THREE.Mesh[]>();

    for (const piece of pieces) {
        const meshes: THREE.Mesh[] = [];
        piece.traverse((child) => {
            if (child instanceof THREE.Mesh) {
                meshes.push(child);
            }
        });

        // The glass laid over a part (see `castOnlyFromSolidParts`) is its
        // child: it's moved up beside it, where it stays, so the part can go.
        // Picked out first, as moving one takes it out of `children`.
        for (const mesh of meshes) {
            const glass = mesh.children.filter(
                (child) => child instanceof THREE.Mesh,
            );

            for (const pane of glass) {
                mesh.parent?.attach(pane);
            }
        }

        for (const mesh of meshes) {
            if (!canBeInstanced(mesh)) {
                continue;
            }

            const key = [
                mesh.geometry.uuid,
                ...materialsOf(mesh).map(({ uuid }) => uuid),
                mesh.castShadow,
                mesh.receiveShadow,
                mesh.renderOrder,
                mesh.layers.mask,
            ].join(' ');
            const copies = copiesOf.get(key) ?? [];
            copies.push(mesh);
            copiesOf.set(key, copies);
        }
    }

    for (const copies of copiesOf.values()) {
        if (copies.length < 2) {
            continue;
        }

        const [first] = copies;
        const instanced = new THREE.InstancedMesh(
            first.geometry,
            first.material,
            copies.length,
        );
        copies.forEach((mesh, i) => {
            instanced.setMatrixAt(i, mesh.matrixWorld);
            mesh.removeFromParent();
        });
        instanced.instanceMatrix.needsUpdate = true;
        instanced.castShadow = first.castShadow;
        instanced.receiveShadow = first.receiveShadow;
        instanced.renderOrder = first.renderOrder;
        instanced.layers.mask = first.layers.mask;
        instanced.computeBoundingSphere();
        instanced.computeBoundingBox();
        scene.add(instanced);
    }
}

/** Whether a part can be drawn as one copy of many: see above. */
function canBeInstanced(mesh: THREE.Mesh): boolean {
    let isShown = true;

    for (let at: THREE.Object3D | null = mesh; at; at = at.parent) {
        isShown &&= at.visible;
    }

    return (
        isShown &&
        !(mesh instanceof THREE.InstancedMesh) &&
        !(mesh instanceof Reflector) &&
        mesh.children.length === 0 &&
        mesh.customDepthMaterial === undefined &&
        mesh.customDistanceMaterial === undefined &&
        mesh.onBeforeRender === THREE.Object3D.prototype.onBeforeRender &&
        mesh.matrixWorld.determinant() > 0 &&
        materialsOf(mesh).every((material) => !material.transparent)
    );
}

/**
 * The material of walls, floors and ceilings: drawn a hair further away than
 * they are, so posters, TVs and rugs lying flat against them stay in front.
 */
function surfaceMaterial(
    parameters: THREE.MeshLambertMaterialParameters,
): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({
        ...parameters,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 2,
    });
}

/** The triangles of the walls, each face with its own colour, in metres. */
function wallMesh(): {
    box: (
        a: [number, number],
        b: [number, number],
        wall: Wall,
        heights: [number, number],
        closes: [boolean, boolean],
    ) => void;
    mesh: () => THREE.Mesh;
} {
    const positions: number[] = [];
    const colors: number[] = [];

    /**
     * A quad a-b-c-d (plan points as [x, y, height], in centimetres) turned
     * to face `outward`.
     */
    const quad = (
        a: Point3,
        b: Point3,
        c: Point3,
        d: Point3,
        outward: Point3,
        color: THREE.Color,
    ): void => {
        const toScene = ([x, y, height]: Point3): THREE.Vector3 =>
            new THREE.Vector3(x * CM, height * CM, y * CM);
        let [pa, pb, pc, pd] = [a, b, c, d].map(toScene);
        const normal = new THREE.Vector3()
            .subVectors(pb, pa)
            .cross(new THREE.Vector3().subVectors(pc, pa));

        if (normal.dot(toScene(outward)) < 0) {
            [pb, pd] = [pd, pb];
        }

        for (const point of [pa, pb, pc, pa, pc, pd]) {
            positions.push(point.x, point.y, point.z);
            colors.push(color.r, color.g, color.b);
        }
    };

    /**
     * A box along the wall's middle line from a to b, h0 to h1 high. Its ends
     * are only closed where they show: an end that lies inside another wall
     * would share that wall's face, and the two would flicker.
     */
    const box = (
        a: [number, number],
        b: [number, number],
        wall: Wall,
        [h0, h1]: [number, number],
        [closeA, closeB]: [boolean, boolean],
    ): void => {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const ux = (b[0] - a[0]) / length;
        const uy = (b[1] - a[1]) / length;
        // Towards its left side (north of a wall drawn eastwards).
        const nx = (uy * wall.thickness) / 2;
        const ny = (-ux * wall.thickness) / 2;
        const left = new THREE.Color(wall.leftSideColor ?? WALL_COLOR);
        const right = new THREE.Color(wall.rightSideColor ?? WALL_COLOR);
        const top =
            wall.leftSideColor === wall.rightSideColor
                ? left
                : new THREE.Color(WALL_COLOR);
        const al = [a[0] + nx, a[1] + ny];
        const bl = [b[0] + nx, b[1] + ny];
        const ar = [a[0] - nx, a[1] - ny];
        const br = [b[0] - nx, b[1] - ny];
        const at = (point: number[], height: number): Point3 => [
            point[0],
            point[1],
            height,
        ];

        quad(
            at(al, h0),
            at(bl, h0),
            at(bl, h1),
            at(al, h1),
            [nx, ny, 0],
            left,
        );
        quad(
            at(ar, h0),
            at(br, h0),
            at(br, h1),
            at(ar, h1),
            [-nx, -ny, 0],
            right,
        );
        quad(
            at(al, h1),
            at(bl, h1),
            at(br, h1),
            at(ar, h1),
            [0, 0, 1],
            top,
        );
        quad(
            at(al, h0),
            at(bl, h0),
            at(br, h0),
            at(ar, h0),
            [0, 0, -1],
            top,
        );

        if (closeA) {
            quad(
                at(al, h0),
                at(ar, h0),
                at(ar, h1),
                at(al, h1),
                [-ux, -uy, 0],
                top,
            );
        }

        if (closeB) {
            quad(
                at(bl, h0),
                at(br, h0),
                at(br, h1),
                at(bl, h1),
                [ux, uy, 0],
                top,
            );
        }
    };

    const mesh = (): THREE.Mesh => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(positions, 3),
        );
        geometry.setAttribute(
            'color',
            new THREE.Float32BufferAttribute(colors, 3),
        );
        geometry.computeVertexNormals();

        return new THREE.Mesh(
            geometry,
            surfaceMaterial({ vertexColors: true }),
        );
    };

    return { box, mesh };
}

type Point3 = [number, number, number];

/**
 * The walls as one mesh: each is sliced up where doors and windows stand in
 * it, and each slice keeps the parts above and below its opening. A slice you
 * can't walk through also becomes a collider.
 */
function buildWalls(home: Home, colliders: Collider[]): THREE.Mesh {
    const mesh = wallMesh();
    // As in Sweet Home 3D, a door or window that's hidden leaves no hole:
    // it isn't built, so its hole would be an empty gap in the wall.
    const openings = home.pieces.filter(
        (piece) => piece.isDoorOrWindow && piece.isVisible,
    );

    for (const wall of home.walls) {
        const segments = wallSegments(wall);
        const isCurved = segments.length > 1;
        // Pieces of a curve reach on a little, so their outer corners close.
        const overlap = isCurved
            ? (wall.thickness / 2) *
                  Math.tan(Math.abs(wall.arcExtent) / ARC_PIECES / 2) +
              0.5
            : 0;

        segments.forEach(([x0, y0, x1, y1], index) => {
            const length = Math.hypot(x1 - x0, y1 - y0);

            if (length < 0.5) {
                return;
            }

            const ux = (x1 - x0) / length;
            const uy = (y1 - y0) / length;
            const isFirst = index === 0;
            const isLast = index === segments.length - 1;
            // Reach on by half the thickness into a wall joined at a corner,
            // so the corner is closed; not where a wall carries straight on,
            // or the two would lie over each other.
            const reachesBack =
                wall.joinsAtStart && !carriesOn(home.walls, x0, y0, -ux, -uy);
            const reachesOn =
                wall.joinsAtEnd && !carriesOn(home.walls, x1, y1, ux, uy);
            const start = isFirst
                ? reachesBack
                    ? -wall.thickness / 2
                    : 0
                : -overlap;
            const end =
                length +
                (isLast ? (reachesOn ? wall.thickness / 2 : 0) : overlap);
            const holes = openingsIn(x0, y0, ux, uy, length, wall, openings);

            const cuts = [
                ...new Set([
                    start,
                    end,
                    ...holes
                        .flatMap((hole) => [hole.from, hole.to])
                        .filter((at) => at > start && at < end),
                ]),
            ].sort((a, b) => a - b);

            // An end inside the corner of another wall stays open, as does
            // the side of an opening that falls inside it.
            const isBuried = (at: number): boolean =>
                (isFirst && reachesBack && at <= wall.thickness / 2 + 0.01) ||
                (isLast &&
                    reachesOn &&
                    at >= length - wall.thickness / 2 - 0.01);

            for (let i = 0; i < cuts.length - 1; i++) {
                const from = cuts[i];
                const to = cuts[i + 1];

                if (to - from < 0.5) {
                    continue;
                }

                const middle = (from + to) / 2;
                const filled = solidSpans(
                    wall.height,
                    holes.filter(
                        (hole) => hole.from <= middle && hole.to >= middle,
                    ),
                );
                const closeA = !(
                    (isFirst && from === start && wall.joinsAtStart) ||
                    isBuried(from)
                );
                const closeB = !(
                    (isLast && to === end && wall.joinsAtEnd) ||
                    isBuried(to)
                );

                for (const span of filled) {
                    mesh.box(
                        [x0 + ux * from, y0 + uy * from],
                        [x0 + ux * to, y0 + uy * to],
                        wall,
                        span,
                        [closeA, closeB],
                    );
                }

                if (
                    filled.some(
                        ([bottom, top]) =>
                            bottom < BODY_TOP && top > BODY_BOTTOM,
                    )
                ) {
                    colliders.push(
                        rectangle(
                            x0 + ux * middle,
                            y0 + uy * middle,
                            to - from,
                            wall.thickness,
                            Math.atan2(uy, ux),
                        ),
                    );
                }
            }
        });
    }

    return mesh.mesh();
}

/**
 * The doors and windows standing in a stretch of wall, as spans along it: a
 * piece stands in the wall if its middle is on it and it's turned along it.
 */
function openingsIn(
    x0: number,
    y0: number,
    ux: number,
    uy: number,
    length: number,
    wall: Wall,
    openings: Piece[],
): Array<{ from: number; to: number; bottom: number; top: number }> {
    return openings.flatMap((piece) => {
        const rx = piece.x - x0;
        const ry = piece.y - y0;
        const along = rx * ux + ry * uy;
        const off = Math.abs(ry * ux - rx * uy);
        const turned = Math.abs(
            Math.cos(piece.angle) * ux + Math.sin(piece.angle) * uy,
        );

        if (
            off > wall.thickness / 2 + piece.depth / 2 + 1 ||
            turned < 0.7 ||
            along < -piece.width / 2 ||
            along > length + piece.width / 2
        ) {
            return [];
        }

        const half = (piece.width / 2) * turned;

        return [
            {
                from: along - half,
                to: along + half,
                bottom: piece.elevation,
                top: piece.elevation + piece.height,
            },
        ];
    });
}

/** The solid heights left of 0..height once the openings are taken out. */
function solidSpans(
    height: number,
    holes: Array<{ bottom: number; top: number }>,
): Array<[number, number]> {
    const spans: Array<[number, number]> = [];
    let at = 0;

    for (const hole of [...holes].sort((a, b) => a.bottom - b.bottom)) {
        if (hole.bottom > at) {
            spans.push([at, Math.min(hole.bottom, height)]);
        }

        at = Math.max(at, hole.top);
    }

    if (at < height) {
        spans.push([at, height]);
    }

    return spans.filter(([bottom, top]) => top - bottom > 0.5);
}

/**
 * Whether another straight wall carries on in line from (x, y), heading
 * (ux, uy).
 */
function carriesOn(
    walls: Wall[],
    x: number,
    y: number,
    ux: number,
    uy: number,
): boolean {
    return walls.some((other) => {
        if (Math.abs(other.arcExtent) > 1e-3) {
            return false;
        }

        const ends = [
            [other.xStart, other.yStart, other.xEnd, other.yEnd],
            [other.xEnd, other.yEnd, other.xStart, other.yStart],
        ];

        return ends.some(([ax, ay, bx, by]) => {
            const length = Math.hypot(bx - ax, by - ay);

            if (length < 1e-6 || Math.hypot(ax - x, ay - y) > 1) {
                return false;
            }

            return (
                ((bx - ax) / length) * ux + ((by - ay) / length) * uy > 0.999
            );
        });
    });
}

/** A wall's middle line as straight pieces; a curved wall bends round its arc. */
function wallSegments(wall: Wall): Array<[number, number, number, number]> {
    const { xStart: x0, yStart: y0, xEnd: x1, yEnd: y1, arcExtent } = wall;

    if (Math.abs(arcExtent) < 1e-3) {
        return [[x0, y0, x1, y1]];
    }

    const length = Math.hypot(x1 - x0, y1 - y0);
    const radius = length / 2 / Math.sin(Math.abs(arcExtent) / 2);
    const off =
        Math.sqrt(Math.max(radius * radius - (length * length) / 4, 0)) *
        Math.sign(arcExtent);
    const centreX = (x0 + x1) / 2 - ((y1 - y0) / length) * off;
    const centreY = (y0 + y1) / 2 + ((x1 - x0) / length) * off;
    const startAngle = Math.atan2(y0 - centreY, x0 - centreX);
    const endAngle = Math.atan2(y1 - centreY, x1 - centreX);
    let turn =
        ((((endAngle - startAngle + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) %
            (2 * Math.PI)) -
        Math.PI;

    // The long way round.
    if (Math.abs(Math.abs(turn) - Math.abs(arcExtent)) > 1e-2) {
        turn -= Math.sign(turn) * 2 * Math.PI;
    }

    const points = Array.from({ length: ARC_PIECES + 1 }, (_, i) => [
        centreX + radius * Math.cos(startAngle + (turn * i) / ARC_PIECES),
        centreY + radius * Math.sin(startAngle + (turn * i) / ARC_PIECES),
    ]);

    return points
        .slice(1)
        .map(([x, y], i): [number, number, number, number] => [
            points[i][0],
            points[i][1],
            x,
            y,
        ]);
}

/**
 * The snowy street far below, one floor and ceiling over the whole building (open
 * areas are often not drawn as rooms) and each room's own floor and ceiling
 * just inside those, so they don't flicker against them.
 */
function addFloorsAndCeilings(scene: THREE.Scene, home: Home): void {
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE).rotateX(-Math.PI / 2),
        surfaceMaterial({ color: GROUND_COLOR }),
    );
    ground.position.y = -STREET_DEPTH;
    // Like the town, out of the lamps' reach: it fills the windows. It still
    // takes the moon's shadows, the building's on the snow among them.
    lightOnlyByMoonAndSky(ground);
    scene.add(ground);

    if (home.walls.length > 0) {
        const [left, right, top, bottom] = planBounds(home.walls);
        const footprint = (): THREE.BufferGeometry =>
            new THREE.PlaneGeometry((right - left) * CM, (bottom - top) * CM)
                .rotateX(-Math.PI / 2)
                .translate(
                    ((left + right) / 2) * CM,
                    0,
                    ((top + bottom) / 2) * CM,
                );

        const floor = new THREE.Mesh(
            footprint(),
            surfaceMaterial({ color: FLOOR_COLOR }),
        );
        floor.position.y = -0.01;
        scene.add(floor);

        // Bare concrete over the open office (see ceiling.ts).
        const ceiling = new THREE.Mesh(
            footprint(),
            concreteMaterial((right - left) * CM, (bottom - top) * CM),
        );
        ceiling.position.y = home.wallHeight * CM + 0.005;
        scene.add(ceiling);
    }

    for (const room of home.rooms) {
        if (room.points.length < 3) {
            continue;
        }

        // Flipped on y, so that turning it flat lands it the right way round.
        const shape = new THREE.Shape(
            room.points.map(([x, y]) => new THREE.Vector2(x * CM, -y * CM)),
        );

        if (room.isFloorVisible && room.floorColor !== null) {
            const floor = new THREE.Mesh(
                new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),
                surfaceMaterial({ color: room.floorColor }),
            );
            scene.add(floor);
        }

        // A walled room has a plain ceiling of its own under the concrete.
        if (hasOwnCeiling(room, home)) {
            const ceiling = new THREE.Mesh(
                new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),
                surfaceMaterial({
                    color: room.ceilingColor ?? CEILING_COLOR,
                    side: THREE.DoubleSide,
                }),
            );
            ceiling.position.y = ceilingHeight(room, home) * CM - 0.01;
            scene.add(ceiling);
        }
    }
}

/** Whether a room has a plain ceiling of its own under the concrete. */
function hasOwnCeiling(room: Room, home: Home): boolean {
    return (
        room.points.length >= 3 &&
        room.isCeilingVisible &&
        (room.ceilingColor !== null || isEnclosed(room, home.walls))
    );
}

/** Whether a piece is a booth you walk into, not its door. */
function isBooth(piece: Piece): boolean {
    return !piece.isDoorOrWindow && BOOTH.test(piece.name);
}

/**
 * How high (cm) the ceiling is over a spot on the plan: a booth's roof, a
 * room's own, or else the building's, less the panels hanging under it.
 */
function ceilingsOf(home: Home): (x: number, y: number) => number {
    const open = home.wallHeight - PANEL_DROP;
    const rooms = [
        ...home.rooms
            .filter((room) => hasOwnCeiling(room, home))
            .map((room) => ({
                points: room.points,
                height: ceilingHeight(room, home),
            })),
        ...home.pieces
            .filter((piece) => piece.isVisible && isBooth(piece))
            .map((booth) => ({
                points: corners(booth),
                height: booth.elevation + booth.height - BOOTH_ROOF,
            })),
    ];

    // Asked every frame: a plain loop, with nothing made to throw away.
    const at: [number, number] = [0, 0];

    return (x, y) => {
        at[0] = x;
        at[1] = y;
        let lowest = open;

        for (const { points, height } of rooms) {
            if (height < lowest && isInside(at, points)) {
                lowest = height;
            }
        }

        return lowest;
    };
}

/**
 * A room's ceiling sits on its own walls, so a lower room inside the hall (a
 * meeting box) gets a roof at its walls' top. A room without walls of its own
 * takes the building's height.
 */
function ceilingHeight(room: Room, home: Home): number {
    const isOnOutline = (x: number, y: number, margin: number): boolean =>
        room.points.some(([x0, y0], i) => {
            const [x1, y1] = room.points[(i + 1) % room.points.length];
            const length = Math.hypot(x1 - x0, y1 - y0);
            const along = THREE.MathUtils.clamp(
                ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) /
                    Math.max(length * length, 1e-6),
                0,
                1,
            );

            return (
                Math.hypot(
                    x - (x0 + (x1 - x0) * along),
                    y - (y0 + (y1 - y0) * along),
                ) <= margin
            );
        });

    const ownWalls = home.walls.filter(
        (wall) =>
            isOnOutline(wall.xStart, wall.yStart, wall.thickness + 5) &&
            isOnOutline(wall.xEnd, wall.yEnd, wall.thickness + 5),
    );

    return ownWalls.length > 0
        ? Math.max(...ownWalls.map((wall) => wall.height))
        : home.wallHeight;
}

/**
 * A low, deep orange light from everywhere, as by a fire on a winter evening,
 * kept dim so the lamps, candles and lights make warm pools in it; cool
 * moonlight through the windows; plus a warm light at each lamp: a hanging
 * lamp shines down in a cone, a standing one all round.
 */
function addLights(scene: THREE.Scene, home: Home): void {
    scene.add(new THREE.HemisphereLight(0xffc08f, 0x5a4232, 1.2));
    scene.add(...moonlight(home));

    const lamps = home.pieces.filter(
        (piece) => piece.isVisible && isLamp(piece),
    );
    [
        ...lamps.filter(isHanging).slice(0, MAX_LAMPS),
        ...lamps
            .filter((piece) => !isHanging(piece))
            .slice(0, MAX_STANDING_LAMPS),
    ].forEach((piece) => {
        const x = piece.x * CM;
        const z = piece.y * CM;

        // A hanging lamp's shade blocks the light going up, so a point
        // light there would put a bright ball on the ceiling.
        if (isHanging(piece)) {
            const light = new THREE.SpotLight(
                LAMP_COLOR,
                6,
                7,
                THREE.MathUtils.degToRad(60),
                0.8,
                2,
            );
            light.position.set(x, piece.elevation * CM - 0.05, z);
            light.target.position.set(x, 0, z);
            scene.add(light, light.target);

            return;
        }

        const light = new THREE.PointLight(LAMP_COLOR, 3, 5, 2);
        light.position.set(x, (piece.elevation + piece.height) * CM - 0.05, z);
        light.shadow.camera.near = LAMP_SHADE;
        scene.add(light);
    });
}

/** Whether a lamp hangs from the ceiling, rather than standing on the floor. */
function isHanging(piece: Piece): boolean {
    return piece.elevation > 100;
}

/**
 * The moon and what it shines at, its shadow's view fitted round the whole
 * building, so every texel of its map falls somewhere in the office.
 */
function moonlight(home: Home): [THREE.DirectionalLight, THREE.Object3D] {
    const moon = new THREE.DirectionalLight(MOON_COLOR, MOON_INTENSITY);

    if (home.walls.length === 0) {
        moon.position.copy(MOONLIGHT_FROM);

        return [moon, moon.target];
    }

    const [minX, maxX, minY, maxY] = planBounds(home.walls);
    const building = new THREE.Box3(
        new THREE.Vector3(minX * CM, 0, minY * CM),
        new THREE.Vector3(maxX * CM, home.wallHeight * CM, maxY * CM),
    );
    const middle = building.getCenter(new THREE.Vector3());
    const reach = building.getSize(new THREE.Vector3()).length();
    moon.target.position.copy(middle);
    moon.position.copy(middle).addScaledVector(MOONLIGHT_FROM, reach);

    // The building's corners as the moon sees them, to fit its view round.
    const view = new THREE.Object3D();
    view.position.copy(moon.position);
    view.lookAt(middle);
    view.updateMatrixWorld();
    const toView = view.matrixWorld.clone().invert();
    const seen = new THREE.Box3();

    for (const x of [building.min.x, building.max.x]) {
        for (const y of [building.min.y, building.max.y]) {
            for (const z of [building.min.z, building.max.z]) {
                seen.expandByPoint(
                    new THREE.Vector3(x, y, z).applyMatrix4(toView),
                );
            }
        }
    }

    // An Object3D looks along +z, a camera along -z: the sides swap.
    const { camera, mapSize } = moon.shadow;
    camera.left = -seen.max.x;
    camera.right = -seen.min.x;
    camera.bottom = seen.min.y;
    camera.top = seen.max.y;
    camera.near = Math.max(seen.min.z - 1, 0.1);
    camera.far = seen.max.z + 1;
    camera.updateProjectionMatrix();
    const width = seen.max.x - seen.min.x;
    const height = seen.max.y - seen.min.y;
    mapSize.set(
        MOON_SHADOW_MAP_SIZE,
        Math.max(
            Math.ceil((MOON_SHADOW_MAP_SIZE * height) / width / 4) * 4,
            256,
        ),
    );
    moon.castShadow = true;
    moon.shadow.bias = MOON_SHADOW_BIAS;
    moon.shadow.normalBias = SHADOW_NORMAL_BIAS;

    return [moon, moon.target];
}

/**
 * The lights cast shadows, which everything solid in the office throws
 * and catches: the spot lights (the ceiling's and the hanging lamps'), the
 * point lights (a standing lamp's, a tree's), with six smaller maps each, and
 * the moon (see `moonlight`). See-through parts (glass, curtains) throw none,
 * even in a model that's partly glass, and catch none either: at their
 * faint opacity you'd hardly see a shadow on them, so working one out there,
 * on top of what's behind them, is GPU time for nothing. What's `outside` is
 * left alone. A
 * point light's view starts where it's set to, past the shade or the
 * branches round it.
 */
function castShadows(scene: THREE.Scene, outside: THREE.Object3D[]): void {
    const partlyGlass: THREE.Mesh[] = [];

    for (const child of scene.children) {
        if (outside.includes(child)) {
            continue;
        }

        child.traverse((object) => {
            if (object instanceof THREE.SpotLight) {
                object.castShadow = true;
                object.shadow.mapSize.setScalar(SHADOW_MAP_SIZE);
                object.shadow.camera.near = SHADOW_NEAR;
                object.shadow.bias = SHADOW_BIAS;
                object.shadow.normalBias = SHADOW_NORMAL_BIAS;
            }

            if (object instanceof THREE.PointLight) {
                object.castShadow = true;
                object.shadow.mapSize.setScalar(POINT_SHADOW_MAP_SIZE);
                object.shadow.bias = SHADOW_BIAS;
                object.shadow.normalBias = SHADOW_NORMAL_BIAS;
            }

            if (object instanceof THREE.Mesh) {
                const materials = materialsOf(object);
                object.castShadow = materials.some(
                    (material) => material.visible && !material.transparent,
                );
                object.receiveShadow = object.castShadow;

                if (
                    object.castShadow &&
                    materials.some((material) => material.transparent)
                ) {
                    partlyGlass.push(object);
                }
            }
        });
    }

    partlyGlass.forEach(castOnlyFromSolidParts);
}

/**
 * The office's lamps reach a few metres at most, never down to the street,
 * yet three.js works every one of them (and its shadow) out for every pixel
 * of the town, which fills the windows. The town's materials leave them
 * out: only the moon and the sky light it, as they did anyway.
 */
function lightOnlyByMoonAndSky(town: THREE.Object3D): void {
    town.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) {
            return;
        }

        for (const material of materialsOf(object)) {
            if (!(material instanceof THREE.MeshLambertMaterial)) {
                continue;
            }

            // three.js writes the number of each kind of light into the
            // shader's text after this, by name: with none of those names
            // left, no spot or point light (or its shadow) is drawn.
            material.onBeforeCompile = (shader) => {
                shader.fragmentShader = withChunks(
                    shader.fragmentShader,
                ).replace(/\bNUM_(SPOT|POINT)_LIGHT\w*/g, '0');
            };
            material.customProgramCacheKey = () => 'without-lamps';
        }
    });
}

/** A shader with its `#include`d chunks written out. */
function withChunks(shader: string): string {
    return shader.replace(/^[ \t]*#include +<([\w./]+)>/gm, (_, chunk) =>
        withChunks(THREE.ShaderChunk[chunk as keyof typeof THREE.ShaderChunk]),
    );
}

/** A material that draws nothing, for a part drawn by another mesh. */
const DRAWN_ELSEWHERE = new THREE.MeshBasicMaterial({ visible: false });

/**
 * A model that's partly glass, a window's frame and its pane in one, would
 * throw a shadow from all of it: three.js casts a mesh whole. Its see-through
 * parts move to a twin of it on the same geometry, which casts nothing, so
 * the moon and the lamps shine through the glass. Each draws only its own
 * parts; clicks still stop at the glass.
 */
function castOnlyFromSolidParts(mesh: THREE.Mesh): void {
    const materials = materialsOf(mesh);
    const glass = new THREE.Mesh(
        mesh.geometry,
        materials.map((material) =>
            material.transparent ? material : DRAWN_ELSEWHERE,
        ),
    );
    glass.castShadow = false;
    glass.receiveShadow = false;
    glass.renderOrder = mesh.renderOrder;
    mesh.material = materials.map((material) =>
        material.transparent ? DRAWN_ELSEWHERE : material,
    );
    mesh.add(glass);
}

/**
 * A piece's OBJ model with its materials, centred on the origin, or null if
 * the file doesn't hold it.
 */
function readModel(
    files: ZipFiles,
    path: string,
    blobUrls: string[],
): LoadedModel | null {
    const found = findModel(files, path);

    if (!found) {
        return null;
    }

    const folder = found.objPath.includes('/')
        ? found.objPath.slice(0, found.objPath.lastIndexOf('/') + 1)
        : '';
    const objText = strFromU8(found.files[found.objPath]);
    const objLoader = new OBJLoader();
    const mtlName = objText.match(/^mtllib\s+(.+?)\s*$/m)?.[1];
    const mtlFile =
        mtlName && Object.hasOwn(found.files, folder + mtlName)
            ? found.files[folder + mtlName]
            : undefined;
    const glass = mtlFile
        ? glassMaterials(strFromU8(mtlFile))
        : new Set<string>();

    if (mtlFile) {
        // Textures load from blob URLs made of the files in the zip, and only
        // from there: a texture the zip doesn't hold (or a web address) gets
        // a plain white pixel instead of a request to the network.
        const manager = new THREE.LoadingManager();
        manager.setURLModifier((url) => {
            const file = Object.hasOwn(found.files, url)
                ? found.files[url]
                : undefined;

            if (!file) {
                return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC';
            }

            const blobUrl = URL.createObjectURL(
                new Blob([file as Uint8Array<ArrayBuffer>]),
            );
            blobUrls.push(blobUrl);

            return blobUrl;
        });

        const mtlLoader = new MTLLoader(manager);
        mtlLoader.setMaterialOptions({ side: THREE.DoubleSide });
        const materials = mtlLoader.parse(strFromU8(mtlFile), folder);
        materials.preload();
        objLoader.setMaterials(materials);
    }

    const object = objLoader.parse(objText);
    const box = new THREE.Box3().setFromObject(object);

    if (box.isEmpty()) {
        return null;
    }

    const size = box.getSize(new THREE.Vector3());
    object.position.sub(box.getCenter(new THREE.Vector3()));

    // Models draw details as thin layers, some lying in the same plane (the
    // face on the TV's screen): each material is drawn a little in front of
    // the ones before it in the file, so the later layer always wins.
    const layers = [
        ...new Set(
            [...objText.matchAll(/^usemtl\s+(.+?)\s*$/gm)].map(
                (match) => match[1],
            ),
        ),
    ];

    object.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) {
            return;
        }

        drawEachMaterialOnce(child);

        for (const material of materialsOf(child)) {
            const layer = layers.indexOf(material.name);

            if (layer > 0) {
                material.polygonOffset = true;
                material.polygonOffsetFactor = -layer;
                material.polygonOffsetUnits = -layer * 2;
            }

            if (glass.has(material.name)) {
                material.transparent = true;
                material.opacity = GLASS_OPACITY;
            }

            // Glass that writes depth hides what's drawn behind it after it.
            // Drawn in one go, not back faces first and then front: three
            // otherwise draws see-through double-sided things twice, and
            // looks up their shaders anew each time, every frame.
            if (material.transparent) {
                material.depthWrite = false;
                material.forceSinglePass = true;
            }
        }
    });

    const centred = new THREE.Group();
    centred.add(object);

    return {
        object: centred,
        size,
        handleSide: handleSide(object, size),
        hasGlass: glass.size > 0,
    };
}

/**
 * The OBJ loader starts a new group, and so a new draw call, each time the
 * file switches material, and models switch back and forth hundreds of times.
 * The mesh's triangles are put in order of material instead, one group each.
 */
function drawEachMaterialOnce(mesh: THREE.Mesh): void {
    const materials = materialsOf(mesh);
    const corners =
        mesh.geometry.index?.count ??
        mesh.geometry.getAttribute('position').count;
    const groups = groupsOf(mesh.geometry, corners);
    const byName = new Map<string, Array<{ start: number; end: number }>>();
    const firstOf = new Map<string, THREE.Material>();

    for (const group of groups) {
        const material = materials[group.materialIndex ?? 0];

        if (!material) {
            continue;
        }

        // Lookalikes share a name: the loader clones per switch, not per look.
        const name = material.name || material.uuid;

        if (!byName.has(name)) {
            byName.set(name, []);
            firstOf.set(name, material);
        }

        byName.get(name)?.push({
            start: group.start,
            end: Math.min(group.start + group.count, corners),
        });
    }

    if (byName.size === groups.length) {
        return;
    }

    // Unshared corners, so a group's range is the same in every attribute.
    const geometry = mesh.geometry.index
        ? mesh.geometry.toNonIndexed()
        : mesh.geometry;
    const spansPerMaterial = [...byName.values()];
    const spans = spansPerMaterial.flat();
    const length = (list: Array<{ start: number; end: number }>): number =>
        list.reduce((sum, span) => sum + span.end - span.start, 0);
    const merged = new THREE.BufferGeometry();

    for (const [name, attribute] of Object.entries(geometry.attributes)) {
        const size = attribute.itemSize;
        const from = attribute.array;
        const to = new (from.constructor as Float32ArrayConstructor)(
            length(spans) * size,
        );
        let at = 0;

        for (const span of spans) {
            to.set(from.subarray(span.start * size, span.end * size), at);
            at += (span.end - span.start) * size;
        }

        merged.setAttribute(
            name,
            new THREE.BufferAttribute(to, size, attribute.normalized),
        );
    }

    let start = 0;
    spansPerMaterial.forEach((list, index) => {
        merged.addGroup(start, length(list), index);
        start += length(list);
    });

    if (geometry !== mesh.geometry) {
        geometry.dispose();
    }

    mesh.geometry.dispose();
    mesh.geometry = merged;
    mesh.material = [...firstOf.values()];
}

/**
 * The names of the see-through materials (glass) in an MTL file: any marked
 * mostly see-through (d below 0.4, or Tr above 0.6), even when a later line
 * sets it solid again, as some of the plan's models do by mistake.
 */
function glassMaterials(mtlText: string): Set<string> {
    const glass = new Set<string>();
    let name: string | null = null;

    for (const line of mtlText.split('\n')) {
        const [keyword, ...values] = line.trim().split(/\s+/);
        const value = Number.parseFloat(values[0]);

        if (keyword === 'newmtl') {
            name = values.join(' ');
        } else if (
            name !== null &&
            ((keyword === 'd' && value < 0.4) ||
                (keyword === 'Tr' && value > 0.6))
        ) {
            glass.add(name);
        }
    }

    return glass;
}

/**
 * Which side of a centred model its handle is on, along x: the middle of the
 * corners drawn with a handle material.
 */
function handleSide(object: THREE.Object3D, size: THREE.Vector3): number {
    let sum = 0;
    let count = 0;

    object.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) {
            return;
        }

        const materials = materialsOf(child);
        const position = child.geometry.getAttribute('position');
        const groups = groupsOf(child.geometry, position.count);

        for (const group of groups) {
            if (!HANDLE.test(materials[group.materialIndex ?? 0]?.name ?? '')) {
                continue;
            }

            const end = Math.min(group.start + group.count, position.count);

            for (let i = group.start; i < end; i++) {
                sum += position.getX(i) + object.position.x;
                count++;
            }
        }
    });

    const middle = count > 0 ? sum / count : 0;

    return Math.abs(middle) > size.x * 0.05 ? Math.sign(middle) : 0;
}

function materialsOf(
    mesh: THREE.Mesh | THREE.Points | THREE.Line,
): THREE.Material[] {
    return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

/** The geometry's draw groups, or one over its first `count` corners. */
function groupsOf(
    geometry: THREE.BufferGeometry,
    count: number,
): typeof geometry.groups {
    return geometry.groups.length
        ? geometry.groups
        : [{ start: 0, count, materialIndex: 0 }];
}

/**
 * A copy of the model squeezed to the piece's size, at its place and angle,
 * with the piece's own colours on it.
 */
function placeModel(model: LoadedModel, piece: Piece): THREE.Object3D {
    const object = model.object.clone(true);

    object.scale.set(
        ((piece.width * CM) / Math.max(model.size.x, 1e-6)) *
            (piece.isMirrored ? -1 : 1),
        (piece.height * CM) / Math.max(model.size.y, 1e-6),
        (piece.depth * CM) / Math.max(model.size.z, 1e-6),
    );
    const elevation =
        piece.elevation < RUG_LIFT && piece.height < 2
            ? RUG_LIFT
            : piece.elevation;
    object.position.set(
        piece.x * CM,
        (elevation + piece.height / 2) * CM,
        piece.y * CM,
    );
    object.rotation.y = -piece.angle;

    if (piece.opacity < 1) {
        swapMaterials(object, (material) =>
            Object.assign(material.clone(), {
                transparent: true,
                opacity: Math.min(material.opacity, piece.opacity),
                depthWrite: false,
            }),
        );
    }

    const hasOwnColors =
        piece.color !== null || Object.keys(piece.materialColors).length > 0;

    if (hasOwnColors) {
        swapMaterials(object, (material) => {
            const hex = piece.materialColors[material.name] ?? piece.color;

            if (hex === null || !('color' in material)) {
                return material;
            }

            const copy = material.clone() as THREE.MeshPhongMaterial;
            copy.color.setHex(hex);
            copy.map = null;

            return copy;
        });
    }

    return object;
}

/**
 * How high (cm) each placed piece's model is over a spot on the plan, seen
 * straight down from just above it: see `TopOf`.
 */
function topsOf(
    placed: Array<{ piece: Piece; object: THREE.Object3D }>,
): TopOf {
    const objects = new Map(placed.map(({ piece, object }) => [piece, object]));
    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const from = new THREE.Vector3();
    objects.forEach((object) => object.updateMatrixWorld(true));

    return (piece, x, y) => {
        const object = objects.get(piece);

        if (!object) {
            return null;
        }

        from.set(x * CM, (piece.elevation + piece.height + 1) * CM, y * CM);
        raycaster.set(from, down);
        const [hit] = raycaster.intersectObject(object, true);

        return hit ? hit.point.y / CM : null;
    };
}

/**
 * A mirror that reflects, laid over a mirror model's glass, facing the way the
 * piece does; or null if the model has no glass to lay it on. Its picture is
 * sized to the screen later (see office-game.ts). The model's own glass stays
 * under it, showing when the reflection is switched off.
 */
function hangMirror(model: LoadedModel, piece: Piece): Reflector | null {
    const glass = new THREE.Box3();

    for (const { material, corners } of trianglesOf(model.object)) {
        if (MIRROR_GLASS.test(material.name)) {
            corners.forEach((corner) => glass.expandByPoint(corner));
        }
    }

    if (glass.isEmpty()) {
        return null;
    }

    // From the model's units to the piece's centimetres, as placeModel does.
    const across = (piece.width / model.size.x) * (piece.isMirrored ? -1 : 1);
    const up = piece.height / model.size.y;
    const out = piece.depth / model.size.z;
    const middle = glass.getCenter(new THREE.Vector3());

    const mirror = new Reflector(
        new THREE.PlaneGeometry(
            (glass.max.x - glass.min.x) * Math.abs(across) * CM,
            (glass.max.y - glass.min.y) * up * CM,
        ),
        {
            color: MIRROR_TINT,
            // The cut-off is exactly the mirror: any bias would let the wall
            // right behind it into the reflection, hiding everything else.
            clipBias: 0,
            multisample: 2,
        },
    );
    mirror.position.set(
        middle.x * across * CM,
        middle.y * up * CM,
        (glass.max.z * out + MIRROR_LIFT) * CM,
    );

    const wall = new THREE.Group();
    wall.position.set(
        piece.x * CM,
        (piece.elevation + piece.height / 2) * CM,
        piece.y * CM,
    );
    wall.rotation.y = -piece.angle;
    wall.add(mirror);

    return mirror;
}

/**
 * Hangs a door's leaf on its hinge, on the side away from its handle (on the
 * left when the model has none), so it can swing round it; a double door's
 * two leaves each on its outer edge, each swinging by itself. The frame
 * stays in the wall (see `doorParts`). One door per leaf.
 */
function hangDoor(
    scene: THREE.Scene,
    model: LoadedModel,
    piece: Piece,
): Door[] {
    const mirror = piece.isMirrored ? -1 : 1;
    const parts = doorParts(model);
    const pivot = new THREE.Group();
    pivot.position.set(
        piece.x * CM,
        (piece.elevation + piece.height / 2) * CM,
        piece.y * CM,
    );
    pivot.rotation.y = -piece.angle;

    const frame = placeModel(parts.frame, piece);
    frame.position.set(0, 0, 0);
    frame.rotation.y = 0;
    pivot.add(frame);

    const leafWidth = piece.width / parts.leaves.length;
    const doors = parts.leaves.map(({ model: leafModel, side }): Door => {
        // Each leaf of a double door hangs on its outer edge; a single door
        // on the side away from its handle.
        const hingeSide = (side || -model.handleSide || -1) * mirror;
        const leaf = placeModel(leafModel, piece);
        leaf.position.set((-hingeSide * piece.width * CM) / 2, 0, 0);
        leaf.rotation.y = 0;

        const hinge = new THREE.Group();
        hinge.position.x = (hingeSide * piece.width * CM) / 2;
        hinge.add(leaf);
        pivot.add(hinge);

        // The leaf's middle, along the door from its middle (cm).
        const off = (hingeSide * (piece.width - leafWidth)) / 2;

        return {
            x: (piece.x + Math.cos(piece.angle) * off) * CM,
            z: (piece.y + Math.sin(piece.angle) * off) * CM,
            cos: Math.cos(piece.angle),
            sin: Math.sin(piece.angle),
            swing: hinge,
            hingeSide,
            width: leafWidth * CM,
            angle: 0,
            speed: 0,
            isLatched: true,
            leftAlone: 0,
        };
    });

    scene.add(pivot);

    return doors;
}

/**
 * A door's model taken apart: the frame that stays in the wall, and the leaf
 * that swings, or a double door's two leaves, each with the side (along x)
 * it is on. The dark box some models wrap round the leaf to fill the hole
 * goes. A frame part that reaches the door's sides or top (a jamb, the head,
 * a sill) stays; one that doesn't (a leaf's bottom rail, the stile where two
 * leaves meet) swings, with the leaf on its side. A door with a handle
 * either side of its middle, close to it, is a double door.
 */
function doorParts(model: LoadedModel): {
    frame: LoadedModel;
    leaves: Array<{ model: LoadedModel; side: number }>;
} {
    const triangles = trianglesOf(model.object);
    const isFrame = (triangle: Triangle): boolean =>
        FRAME.test(triangle.material.name);
    const edge = model.size.x * 0.005;
    const bounds = new THREE.Box3();
    triangles.forEach(({ corners }) =>
        corners.forEach((corner) => bounds.expandByPoint(corner)),
    );

    // The frame's parts: a model lists each part's faces one after another,
    // so a part is a run of frame triangles each sharing a corner with the
    // run so far. (Parts that merely touch, a rail on a jamb, stay apart.)
    const partOf = triangles.map(() => -1);
    const parts: THREE.Box3[] = [];
    let corners = new Set<string>();

    triangles.forEach((triangle, i) => {
        if (!isFrame(triangle)) {
            return;
        }

        const keys = triangle.corners.map((corner) =>
            corner
                .toArray()
                .map((value) => value.toFixed(3))
                .join(),
        );

        if (parts.length === 0 || !keys.some((key) => corners.has(key))) {
            parts.push(new THREE.Box3());
            corners = new Set();
        }

        keys.forEach((key) => corners.add(key));
        triangle.corners.forEach((corner) =>
            parts[parts.length - 1].expandByPoint(corner),
        );
        partOf[i] = parts.length - 1;
    });

    // Where along x each triangle that swings is, or null if it doesn't.
    const swingsAt = triangles.map((triangle, i): number | null => {
        if (RECESS.test(triangle.material.name)) {
            return null;
        }

        if (!isFrame(triangle)) {
            return triangle.middle.x;
        }

        const part = parts[partOf[i]];
        const reachesOut =
            part.min.x <= bounds.min.x + edge ||
            part.max.x >= bounds.max.x - edge ||
            part.max.y >= bounds.max.y - edge;

        return reachesOut ? null : (part.min.x + part.max.x) / 2;
    });

    const handles = triangles.filter(({ material }) =>
        HANDLE.test(material.name),
    );
    const isNearMiddle = (side: number): boolean => {
        const own = handles.filter(({ middle }) =>
            side < 0 ? middle.x < 0 : middle.x > 0,
        );

        return (
            own.length > 0 &&
            own.every(
                ({ middle }) =>
                    Math.abs(middle.x) < model.size.x * DOUBLE_DOOR_HANDLES,
            )
        );
    };
    const isDouble = isNearMiddle(-1) && isNearMiddle(1);

    return {
        frame: keepTriangles(
            model,
            triangles.map(
                (triangle, i) => isFrame(triangle) && swingsAt[i] === null,
            ),
        ),
        leaves: isDouble
            ? [-1, 1].map((side) => ({
                  // What's on the line between them goes left.
                  model: keepTriangles(
                      model,
                      swingsAt.map(
                          (x) => x !== null && (side < 0 ? x <= 0 : x > 0),
                      ),
                  ),
                  side,
              }))
            : [
                  {
                      model: keepTriangles(
                          model,
                          swingsAt.map((x) => x !== null),
                      ),
                      side: 0,
                  },
              ],
    };
}

/** A triangle of a model: its material, corners and middle. */
type Triangle = {
    material: THREE.Material;
    corners: THREE.Vector3[];
    middle: THREE.Vector3;
};

/**
 * Every triangle of a model, in the model's own (centred) terms, in the
 * order `keepTriangles` goes through them.
 */
function trianglesOf(object: THREE.Object3D): Triangle[] {
    const triangles: Triangle[] = [];

    forEachTriangle(object, (geometry, i, material, matrix) => {
        const position = geometry.getAttribute('position');
        const corners = [0, 1, 2].map((k) =>
            new THREE.Vector3()
                .fromBufferAttribute(position, i + k)
                .applyMatrix4(matrix),
        );
        const middle = corners
            .reduce((sum, corner) => sum.add(corner), new THREE.Vector3())
            .divideScalar(3);
        triangles.push({ material, corners, middle });
    });

    return triangles;
}

/**
 * A copy of a model with only the triangles whose turn in `trianglesOf` is
 * marked to keep. The size stays the model's, so a part is placed just
 * where it is in the whole.
 */
function keepTriangles(model: LoadedModel, keep: boolean[]): LoadedModel {
    const object = model.object.clone(true);
    const kept = new Map<
        THREE.Mesh,
        {
            values: Record<string, number[]>;
            itemSizes: Record<string, number>;
            groups: Array<{
                start: number;
                count: number;
                materialIndex: number;
            }>;
            count: number;
        }
    >();
    let turn = 0;

    forEachTriangle(
        object,
        (geometry, i, _material, _matrix, mesh, materialIndex) => {
            if (!keep[turn++]) {
                return;
            }

            const copy = kept.get(mesh) ?? {
                values: {},
                itemSizes: {},
                groups: [],
                count: 0,
            };
            kept.set(mesh, copy);
            const last = copy.groups[copy.groups.length - 1];

            if (
                last?.materialIndex === materialIndex &&
                last.start + last.count === copy.count
            ) {
                last.count += 3;
            } else {
                copy.groups.push({
                    start: copy.count,
                    count: 3,
                    materialIndex,
                });
            }

            for (const [name, attribute] of Object.entries(
                geometry.attributes,
            )) {
                const values = (copy.values[name] ??= []);
                copy.itemSizes[name] = attribute.itemSize;

                for (let k = 0; k < 3; k++) {
                    for (let c = 0; c < attribute.itemSize; c++) {
                        values.push(attribute.getComponent(i + k, c));
                    }
                }
            }

            copy.count += 3;
        },
    );

    object.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) {
            return;
        }

        const copy = kept.get(child);
        const geometry = new THREE.BufferGeometry();

        if (!copy) {
            // Nothing of it is kept: an empty mesh, not drawn.
            geometry.setAttribute(
                'position',
                new THREE.Float32BufferAttribute([], 3),
            );
            child.visible = false;
        } else {
            for (const [name, values] of Object.entries(copy.values)) {
                geometry.setAttribute(
                    name,
                    new THREE.Float32BufferAttribute(
                        values,
                        copy.itemSizes[name],
                    ),
                );
            }

            copy.groups.forEach(({ start, count, materialIndex }) =>
                geometry.addGroup(start, count, materialIndex),
            );
        }

        child.geometry = geometry;
    });

    return { ...model, object };
}

/**
 * Goes through each triangle of each mesh of a model: its unindexed
 * geometry, the triangle's first corner there, its material, the matrix to
 * the model's own terms, the mesh, and its material's place in the mesh.
 */
function forEachTriangle(
    object: THREE.Object3D,
    each: (
        geometry: THREE.BufferGeometry,
        first: number,
        material: THREE.Material,
        matrix: THREE.Matrix4,
        mesh: THREE.Mesh,
        materialIndex: number,
    ) => void,
): void {
    object.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    object.traverse((child) => {
        if (child instanceof THREE.Mesh) {
            meshes.push(child);
        }
    });

    for (const mesh of meshes) {
        const geometry = mesh.geometry.index
            ? mesh.geometry.toNonIndexed()
            : mesh.geometry;
        const position = geometry.getAttribute('position');
        const materials = materialsOf(mesh);
        const groups = groupsOf(geometry, position.count);

        for (const group of groups) {
            const materialIndex = group.materialIndex ?? 0;
            const end = Math.min(group.start + group.count, position.count);

            for (let i = group.start; i + 2 < end; i += 3) {
                each(
                    geometry,
                    i,
                    materials[materialIndex],
                    mesh.matrixWorld,
                    mesh,
                    materialIndex,
                );
            }
        }

        if (geometry !== mesh.geometry) {
            geometry.dispose();
        }
    }
}

/**
 * Where a placed lamp's bulbs are (m), and how big each is across: its lit
 * parts, found by material name, in clumps. A lamp with none of them (a strip
 * light, lit all along) has no bulb to glow.
 */
function bulbsOf(object: THREE.Object3D): Bulb[] {
    const clumps: THREE.Box3[] = [];
    const corner = new THREE.Vector3();
    object.updateWorldMatrix(true, true);

    object.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) {
            return;
        }

        const materials = materialsOf(child);
        const position = child.geometry.getAttribute('position');
        const groups = groupsOf(child.geometry, position.count);

        for (const group of groups) {
            const material = materials[group.materialIndex ?? 0];

            if (!material?.visible || !BULB.test(material.name)) {
                continue;
            }

            const end = Math.min(group.start + group.count, position.count);

            // Triangle by triangle, each joining the clump it touches.
            for (let i = group.start; i + 2 < end; i += 3) {
                const triangle = new THREE.Box3();

                for (let j = i; j < i + 3; j++) {
                    triangle.expandByPoint(
                        corner
                            .fromBufferAttribute(position, j)
                            .applyMatrix4(child.matrixWorld),
                    );
                }

                const near = triangle.clone().expandByScalar(BULB_GAP);
                const clump = clumps.find((box) => box.intersectsBox(near));

                if (clump) {
                    clump.union(triangle);
                } else {
                    clumps.push(triangle);
                }
            }
        }
    });

    // Clumps that grew into each other are one bulb.
    for (let i = clumps.length - 1; i > 0; i--) {
        const near = clumps[i].clone().expandByScalar(BULB_GAP);
        const other = clumps.findIndex(
            (box, j) => j < i && box.intersectsBox(near),
        );

        if (other >= 0) {
            clumps[other].union(clumps[i]);
            clumps.splice(i, 1);
            // The grown clump may reach one it didn't before.
            i = clumps.length;
        }
    }

    return clumps.map((box) => {
        const size = box.getSize(new THREE.Vector3());

        return {
            at: box.getCenter(new THREE.Vector3()),
            across: Math.max(size.x, size.y, size.z),
        };
    });
}

/** Puts `swap(material)` in place of each of the object's materials. */
function swapMaterials(
    object: THREE.Object3D,
    swap: (material: THREE.Material) => THREE.Material,
): void {
    object.traverse((child) => {
        if (child instanceof THREE.Mesh) {
            child.material = Array.isArray(child.material)
                ? child.material.map(swap)
                : swap(child.material);
        }
    });
}

/**
 * Closes the wall each curtain hangs in, with a row of the plan's interior
 * windows in it instead, and hangs the curtain, half see-through, just in
 * front of it, so it cuts no hole of its own.
 */
function hangCurtainsInFrontOfWalls(home: Home): Home {
    const pane = home.pieces.find(
        (piece) =>
            piece.isDoorOrWindow &&
            piece.model !== '' &&
            /binnenraam$|interior/i.test(piece.name),
    );
    const pieces: Piece[] = [];

    for (const piece of home.pieces) {
        if (!piece.isDoorOrWindow || !CURTAIN.test(piece.name)) {
            pieces.push(piece);

            continue;
        }

        const wall = home.walls.find(
            (candidate) =>
                segmentDistance(
                    [piece.x, piece.y],
                    [candidate.xStart, candidate.yStart],
                    [candidate.xEnd, candidate.yEnd],
                ) < 1,
        );
        const out = (wall?.thickness ?? 10) / 2 + piece.depth / 2 + 2;
        const ux = Math.cos(piece.angle);
        const uy = Math.sin(piece.angle);

        if (pane) {
            const count = Math.max(1, Math.round(piece.width / CURTAIN_PANE));
            const step = piece.width / count;

            for (let i = 0; i < count; i++) {
                const along = (i + 0.5) * step - piece.width / 2;
                pieces.push({
                    ...pane,
                    x: piece.x + ux * along,
                    y: piece.y + uy * along,
                    angle: piece.angle,
                    width: step - CURTAIN_MULLION,
                });
            }
        }

        pieces.push({
            ...piece,
            x: piece.x - uy * out,
            y: piece.y + ux * out,
            opacity: CURTAIN_OPACITY,
        });
    }

    return { ...home, pieces };
}

/** Whether a piece is something thin fixed on a door's leaf: a number, a sign. */
function isFixedOnDoor(piece: Piece, door: Piece): boolean {
    const rx = piece.x - door.x;
    const ry = piece.y - door.y;
    const along = rx * Math.cos(door.angle) + ry * Math.sin(door.angle);
    const across = -rx * Math.sin(door.angle) + ry * Math.cos(door.angle);

    return (
        !piece.isDoorOrWindow &&
        piece.depth < 10 &&
        Math.abs(along) + piece.width / 2 <= door.width / 2 + 1 &&
        Math.abs(across) < door.depth / 2 + 6 &&
        piece.elevation >= door.elevation &&
        piece.elevation + piece.height <= door.elevation + door.height + 1
    );
}

function isDoor(piece: Piece): boolean {
    return (
        piece.isDoorOrWindow &&
        piece.elevation < 50 &&
        /deur|door/i.test(`${piece.name} ${piece.model}`) &&
        !/frame/i.test(piece.name) &&
        !LOCKED.test(piece.name)
    );
}

function isLamp(piece: Piece): boolean {
    return piece.isLight || /lamp|light/i.test(piece.name);
}

/**
 * Whether you bump into a piece: anything standing in your way. Things hung
 * high on a wall or flat on the floor, like rugs, you walk under or over.
 */
function blocksTheWay(piece: Piece): boolean {
    return (
        !isLamp(piece) &&
        piece.elevation < BODY_TOP - 80 &&
        piece.elevation + piece.height > BODY_BOTTOM
    );
}

/**
 * A rectangle on the plan (centimetres) as a collider (metres), as high as
 * `top` (centimetres) or, like a wall, too high to get on.
 */
function rectangle(
    x: number,
    y: number,
    width: number,
    depth: number,
    angle: number,
    top = Infinity,
): Collider {
    return {
        x: x * CM,
        z: y * CM,
        halfWidth: (Math.max(width, 1) / 2) * CM,
        halfDepth: (Math.max(depth, 1) / 2) * CM,
        cos: Math.cos(angle),
        sin: Math.sin(angle),
        top: top * CM,
    };
}

/**
 * Where you start: just inside the entrance, looking into the office. Without
 * one, the virtual visitor's place, looking their way (Sweet Home 3D's yaw
 * looks along (-sin, cos) on the plan).
 */
function startOf(home: Home): Level['start'] {
    const entrance = home.pieces.find((piece) => ENTRANCE.test(piece.name));

    if (entrance) {
        // A piece's front faces (-sin, cos) on the plan; the entrance faces in.
        const frontX = -Math.sin(entrance.angle);
        const frontY = Math.cos(entrance.angle);

        return {
            x: (entrance.x + frontX * ENTRANCE_STEP) * CM,
            z: (entrance.y + frontY * ENTRANCE_STEP) * CM,
            rotationY: Math.atan2(-frontX, -frontY),
        };
    }

    if (home.start) {
        return {
            x: home.start.x * CM,
            z: home.start.y * CM,
            rotationY: Math.PI - home.start.yaw,
        };
    }

    const points = home.rooms.flatMap((room) => room.points);
    const average = (values: number[]): number =>
        values.reduce((sum, value) => sum + value, 0) /
        Math.max(values.length, 1);

    return {
        x: average(points.map(([x]) => x)) * CM,
        z: average(points.map(([, y]) => y)) * CM,
        rotationY: 0,
    };
}

function disposeScene(scene: THREE.Scene): void {
    const materials = new Set<THREE.Material>();

    scene.traverse((child) => {
        if (
            child instanceof THREE.Mesh ||
            child instanceof THREE.Points ||
            child instanceof THREE.Line
        ) {
            child.geometry.dispose();
            materialsOf(child).forEach((material) => materials.add(material));
        }

        // Sprites all share one geometry, for good: let go of all the same,
        // as each renderer that drew it hangs on it (a listener for its
        // dispose), and with it the whole renderer, run after run. It's sent
        // to the graphics card again the next time a sprite is drawn.
        if (child instanceof THREE.Sprite) {
            child.geometry.dispose();
            materials.add(child.material);
        }

        // An instanced mesh's own buffers, where each copy stands, and a
        // light's shadow map: neither goes with the geometry or the renderer.
        if (
            child instanceof THREE.InstancedMesh ||
            child instanceof THREE.Light
        ) {
            child.dispose();
        }
    });

    materials.forEach((material) => {
        if ('map' in material && material.map instanceof THREE.Texture) {
            material.map.dispose();
        }

        if (
            'emissiveMap' in material &&
            material.emissiveMap instanceof THREE.Texture
        ) {
            material.emissiveMap.dispose();
        }

        material.dispose();
    });
}
