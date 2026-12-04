import * as THREE from 'three';
import { blobShadow } from './blob-shadow';
import type { Collider } from './build-level';
import { unseededRandom } from './elf-hats';
import {
    buildPhone,
    buildPhoneTable,
    PHONE_TABLE_HEIGHT,
    PHONE_TABLE_SIZE,
} from './phone';
import { isInTheWay, reachOf } from './pick-up';
import type { Area } from './scatter';
import type { Home, Piece } from './sh3d';

/**
 * A secret passage from the phone booth into the room behind the curtains,
 * next to the storeroom. The booth's dark back panel is a door, and in the
 * booth's corner stands an empty phone table. The phone that belongs on it,
 * an old rotary one, is hidden somewhere awkward, a different place each
 * game: walk up to it and you take it, walk into the booth with it and it goes on its table,
 * rings, and the back swings open into the room. From then on it opens
 * whenever you come up to the table, or to the door from the room, so you
 * can't be shut in; walk away and it swings shut behind you.
 *
 * Lengths are in centimetres in the booth's own terms: `u` across it towards
 * its back (its model's x), `v` along its back (its model's z), from its
 * middle.
 */

const CM = 0.01;

/** The booth with the passage (by name). */
const PASSAGE_BOOTH = /belhokje|phone booth/i;

/**
 * Where the phone may be hidden, one picked each game: on the plan (cm),
 * how high it lies, the way it faces (plan radians, as a piece's), and
 * whether it's under something you have to crouch to see under. Places you
 * only find by looking where nobody looks, none of them where an elf hat
 * may be.
 */
const PHONE_HIDING_PLACES: Array<{
    x: number;
    y: number;
    elevation: number;
    angle: number;
    isUnderneath?: true;
}> = [
    // On the closed lid of one of the toilets, behind its stall door.
    { x: 1111.5, y: 68.5, elevation: 40, angle: Math.PI / 2 + 0.4 },
    { x: 1111.5, y: 201.1, elevation: 40, angle: Math.PI / 2 - 0.3 },
    { x: 1111.5, y: 333.7, elevation: 40, angle: Math.PI / 2 + 0.4 },
    // On the windowsill of the closed office, under the blinds.
    { x: -381, y: 525, elevation: 85, angle: -Math.PI / 2 + 0.2 },
    // On the floor under the last desk by the window, in bureau's 6.
    { x: 3640, y: -372, elevation: 0, angle: Math.PI + 0.3 },
    // On the floor of the storeroom, in the dark corner behind its door.
    { x: 1965, y: -465, elevation: 0, angle: 0.6 },
    // At the end of the canteen's kitchen counter, at its front edge: not
    // so near the wall behind it that you'd reach it from the toilets.
    { x: 765, y: 60, elevation: 92, angle: Math.PI / 2 - 0.2 },
    // On the rug under the canteen's low round table.
    { x: 405, y: 340, elevation: 1.5, angle: 0.4 },
    // On the washbasin counter in the toilets, between the basins.
    { x: 850, y: 225, elevation: 92, angle: -Math.PI / 2 - 0.3 },
    // On the windowsill by the green armchairs.
    { x: -380, y: -40, elevation: 85, angle: -Math.PI / 2 + 0.3 },
    // On the front corner of the lounge's chaise longue.
    { x: 3290, y: 475, elevation: 46, angle: 0.7 },
    // On the floor of the first meeting room, under its TV.
    { x: 2690, y: -400, elevation: 0, angle: -Math.PI / 2 },
    // On the floor under a pair of desks in the open office, where they meet
    // under the acoustic screen.
    { x: 460, y: -297, elevation: 0, angle: 0.5, isUnderneath: true },
    { x: 2834, y: 407, elevation: 0, angle: Math.PI - 0.4, isUnderneath: true },
    { x: -247, y: -297, elevation: 0, angle: -0.3, isUnderneath: true },
    // On the floor behind the monstera's planter in the lounge, under the TV.
    { x: 2960, y: 525, elevation: 0, angle: Math.PI / 2 + 0.3 },
    // On the floor under the canteen's bar along the glass, between two of
    // its stools.
    { x: 25, y: 155, elevation: 0, angle: Math.PI / 2 - 0.2 },
];
/** Kept free of presents and toys round each place it may be hidden (cm). */
const HIDING_CLEARANCE = 25;

/** The back panel's thickness and height: as in the booth's model. */
const PANEL_THICKNESS = 3;
const PANEL_HEIGHT = 220;
/** The door in it: how wide and high, and how far from the back's south end its hinge is. */
const DOOR_WIDTH = 90;
const DOOR_HEIGHT = 212;
const HINGE_FROM_SOUTH = 15;
/** The hole in the wall behind it: a little more than the door, all round. */
const HOLE_CLEARANCE = 2;
/** The wall stands this far (to its middle) behind the booth's back. */
const WALL_BEHIND = 3.75;
/** The hole is this deep, so it reaches through the whole wall. */
const HOLE_DEPTH = 12;
/** The booth's inside stops this far short of its south side: the wall. */
const SOUTH_WALL = 7.5;
/** The table stands this far off the back and the south wall. */
const TABLE_GAP = 2;
/** The phone on it is turned a little, from facing into the booth. */
const PLACED_SKEW = 0.25;

/** How far (radians) the door swings open, how long (s) it takes. */
const OPEN_ANGLE = Math.PI / 2;
export const SWING_SECONDS = 1.8;
/**
 * What you click to take the phone: a ball this big (m) round it, this high
 * (m) above where it lies.
 */
const PHONE_HIT_RADIUS = 0.18;
const PHONE_HIT_LIFT = 0.07;
/** The first time you come this close (m) to it, you're told to click it. */
const NEAR_THE_PHONE = 1.5;
/** The soft shadow it throws on what it lies on: this wide round (cm). */
const PHONE_SHADOW_RADIUS = 16;
/**
 * Within this (m) of the table, inside the booth, you put it down, or it
 * opens for you: not from the corridor, through the booth's wall.
 */
const TABLE_REACH = 0.8;
/** How long (s) it rings once it's back, how fast and how high it rattles. */
export const RING_SECONDS = 1.6;
const RATTLE_SPEED = 45;
const RATTLE_HEIGHT = 0.6;
const RATTLE_TILT = 0.04;
/** Within this (m) of the doorway, on the room's side, it opens for you. */
const ROOM_SIDE_REACH = 1;
/** Further than this (m) from the doorway for this long (s), it shuts. */
const SHUTS_FROM = 2;
const SHUTS_AFTER = 2;
const LEAF_THICKNESS = PANEL_THICKNESS * CM;

/**
 * What just happened: you came near the phone for the first time (where
 * it's under something, so you know to crouch), took it, or put it back.
 */
export type PassageEvent =
    | 'phoneNear'
    | 'phoneNearUnderneath'
    | 'phoneFound'
    | 'phonePlaced';

export type SecretPassage = {
    object: THREE.Object3D;
    /**
     * What you can't walk through: the door where it stands now, and the
     * phone table.
     */
    colliders: () => Collider[];
    /**
     * Where (m) any of it moves now, so the shadows there have to be drawn
     * again: the door while it swings or the phone rings in the booth, and
     * where the phone was just taken from or put down. Empty while it all
     * stands still.
     */
    movingAt: () => THREE.Vector3[];
    /** Whether the door is opening, or open; else it's shutting, or shut. */
    isOpening: () => boolean;
    /** Where (m) the door is, in the booth's back: what you hear it from. */
    doorAt: THREE.Vector3;
    /** Where (m) the phone is now, hidden or on its table. */
    phoneAt: () => THREE.Vector3;
    /**
     * Puts the phone down and opens or shuts the door for where you are (x, z
     * in metres); says so when you put it down, or first come near it.
     */
    update: (player: THREE.Vector2, seconds: number) => PassageEvent | null;
    /**
     * Takes the phone if the `raycaster` (from your eyes) points at it, it's
     * within reach and nothing in the `scene` is in the way.
     */
    click: (
        raycaster: THREE.Raycaster,
        scene: THREE.Object3D,
    ) => 'phoneFound' | null;
};

/** The booth in the plan that has the passage in its back, if there is one. */
export function passageBooth(home: Home): Piece | null {
    return (
        home.pieces.find(
            (piece) =>
                piece.isVisible &&
                !piece.isDoorOrWindow &&
                PASSAGE_BOOTH.test(piece.name),
        ) ?? null
    );
}

/**
 * Where the door is in the booth's terms: its hinge (on the back's outer
 * face) and the middle of the doorway along the back.
 */
function doorway(booth: Piece): { u: number; hingeV: number; middleV: number } {
    const hingeV = booth.depth / 2 - HINGE_FROM_SOUTH;

    return { u: booth.width / 2, hingeV, middleV: hingeV - DOOR_WIDTH / 2 };
}

/** Where the phone table stands, in the booth's terms. */
function tableSpot(booth: Piece): { u: number; v: number } {
    const half = PHONE_TABLE_SIZE / 2 + TABLE_GAP;

    return {
        u: booth.width / 2 - PANEL_THICKNESS - half,
        v: booth.depth / 2 - SOUTH_WALL - half,
    };
}

/** A point in the booth's terms (cm) on the plan (cm). */
function onPlan(booth: Piece, u: number, v: number): [number, number] {
    const cos = Math.cos(booth.angle);
    const sin = Math.sin(booth.angle);

    return [booth.x + u * cos - v * sin, booth.y + u * sin + v * cos];
}

/**
 * The plan with a hole in the wall behind the booth's door, for the walls to
 * be built with: a doorway with no door of its own, as the booth's panel is
 * the door.
 */
export function cutSecretPassage(home: Home): Home {
    const booth = passageBooth(home);

    if (!booth) {
        return home;
    }

    const { u, middleV } = doorway(booth);
    const [x, y] = onPlan(booth, u + WALL_BEHIND, middleV);
    const hole: Piece = {
        ...booth,
        name: 'Geheime doorgang',
        model: '',
        isDoorOrWindow: true,
        isLight: false,
        x,
        y,
        elevation: 0,
        angle: booth.angle + Math.PI / 2,
        width: DOOR_WIDTH + 2 * HOLE_CLEARANCE,
        depth: HOLE_DEPTH,
        height: DOOR_HEIGHT + HOLE_CLEARANCE,
    };

    return { ...home, pieces: [...home.pieces, hole] };
}

/**
 * What to keep the presents out of: the door's swing into the room, and the
 * phone table's corner of the booth, so you can get at it.
 */
export function passageKeepClear(home: Home): Area[] {
    const booth = passageBooth(home);

    if (!booth) {
        return [];
    }

    const { u, middleV } = doorway(booth);
    const table = tableSpot(booth);
    const cos = Math.cos(booth.angle);
    const sin = Math.sin(booth.angle);
    const area = (atU: number, atV: number, half: number): Area => {
        const [x, y] = onPlan(booth, atU, atV);

        return { x, y, halfWidth: half, halfDepth: half, cos, sin };
    };

    return [
        area(u + DOOR_WIDTH / 2, middleV, DOOR_WIDTH / 2 + 15),
        area(table.u, table.v, PHONE_TABLE_SIZE / 2 + 10),
        ...PHONE_HIDING_PLACES.map(({ x, y }) => ({
            x,
            y,
            halfWidth: HIDING_CLEARANCE,
            halfDepth: HIDING_CLEARANCE,
            cos: 1,
            sin: 0,
        })),
    ];
}

/**
 * The booth's back panel, made of `panelMaterial`: the door in it, on its
 * hinge, and the panel round it; the phone table in the booth's corner; and
 * the phone, hidden in one of its hiding places.
 */
export function buildSecretPassage(
    booth: Piece,
    panelMaterial: THREE.Material,
    random: () => number = unseededRandom,
): SecretPassage {
    const object = new THREE.Group();
    const group = new THREE.Group();
    object.add(group);
    group.position.set(booth.x * CM, 0, booth.y * CM);
    group.rotation.y = -booth.angle;

    const { u, hingeV, middleV } = doorway(booth);
    const north = -booth.depth / 2;
    const south = booth.depth / 2;
    const doorNorth = hingeV - DOOR_WIDTH;

    /** A piece of the panel from v0 to v1 along the back, h0 to h1 high. */
    const panel = (
        v0: number,
        v1: number,
        h0: number,
        h1: number,
    ): THREE.Mesh => {
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(
                PANEL_THICKNESS * CM,
                (h1 - h0) * CM,
                (v1 - v0) * CM,
            ),
            panelMaterial,
        );
        mesh.position.set(
            (u - PANEL_THICKNESS / 2) * CM,
            ((h0 + h1) / 2) * CM,
            ((v0 + v1) / 2) * CM,
        );

        return mesh;
    };

    group.add(
        panel(north, doorNorth, 0, PANEL_HEIGHT),
        panel(hingeV, south, 0, PANEL_HEIGHT),
        panel(doorNorth, hingeV, DOOR_HEIGHT, PANEL_HEIGHT),
    );

    // The door turns about its hinge, on the back's outer face.
    const hinge = new THREE.Group();
    hinge.position.set(u * CM, 0, hingeV * CM);
    const door = panel(doorNorth, hingeV, 0, DOOR_HEIGHT);
    door.position.x -= u * CM;
    door.position.z -= hingeV * CM;
    hinge.add(door);
    group.add(hinge);

    // The table, and the phone, first where it's hidden.
    const table = tableSpot(booth);
    const tableMesh = buildPhoneTable();
    tableMesh.position.set(table.u * CM, 0, table.v * CM);
    tableMesh.scale.setScalar(CM);
    group.add(tableMesh);

    const phone = buildPhone();
    phone.object.scale.setScalar(CM);
    // A soft shadow under it, wherever it lies (cm, as the phone is).
    phone.object.add(blobShadow(PHONE_SHADOW_RADIUS, 1).object);
    const hidingPlace =
        PHONE_HIDING_PLACES[Math.floor(random() * PHONE_HIDING_PLACES.length)];
    /** Where the phone is: hidden, with you, or back on its table. */
    let phoneIs: 'hidden' | 'carried' | 'placed' = 'hidden';
    const { x: phoneX, y: phoneY } = hidingPlace;

    const putOnTable = (): void => {
        group.add(phone.object);
        phone.object.visible = true;
        phone.object.position.set(
            table.u * CM,
            PHONE_TABLE_HEIGHT * CM,
            table.v * CM,
        );
        // Facing into the booth, away from its back.
        phone.object.rotation.set(0, -Math.PI / 2 + PLACED_SKEW, 0);
    };

    object.add(phone.object);
    phone.object.position.set(
        phoneX * CM,
        hidingPlace.elevation * CM,
        phoneY * CM,
    );
    phone.object.rotation.y = -hidingPlace.angle;

    const back = new THREE.Vector2(
        Math.cos(booth.angle),
        Math.sin(booth.angle),
    );
    const [tableX, tableY] = onPlan(booth, table.u, table.v);
    const tableCollider: Collider = {
        x: tableX * CM,
        z: tableY * CM,
        halfWidth: (PHONE_TABLE_SIZE / 2) * CM,
        halfDepth: (PHONE_TABLE_SIZE / 2) * CM,
        cos: back.x,
        sin: back.y,
        top: Infinity,
    };
    const [doorwayX, doorwayY] = onPlan(booth, u + WALL_BEHIND, middleV);
    /** A way in the booth's terms (u, v), on the plan. */
    const turned = (alongU: number, alongV: number): [number, number] => [
        alongU * back.x - alongV * back.y,
        alongU * back.y + alongV * back.x,
    ];
    const [hingeX, hingeY] = onPlan(booth, u, hingeV);
    /** Whether (x, z, m) is inside the booth's walls, in its own terms. */
    const isInBooth = (player: THREE.Vector2): boolean => {
        const dx = player.x / CM - booth.x;
        const dy = player.y / CM - booth.y;

        return (
            Math.abs(dx * back.x + dy * back.y) < booth.width / 2 &&
            Math.abs(-dx * back.y + dy * back.x) < booth.depth / 2
        );
    };

    /** How far open it is, 0 to 1, and whether it's opening or shutting. */
    let open = 0;
    let isOpening = false;
    let farFor = 0;
    let ringingFor = 0;
    let wasNearThePhone = false;
    /**
     * Where the phone was taken from, since the last update (a click comes
     * between frames); and where it moved in this one.
     */
    let takenFrom: THREE.Vector3 | null = null;
    let movedAt: THREE.Vector3[] = [];
    const phoneMiddle = new THREE.Vector3(
        phoneX * CM,
        hidingPlace.elevation * CM + PHONE_HIT_LIFT,
        phoneY * CM,
    );

    const leaf = (): Collider => {
        // Along the door from its hinge, and into the booth through it,
        // as it has swung, in the booth's terms and then on the plan.
        const swing = hinge.rotation.y;
        const [alongX, alongY] = turned(-Math.sin(swing), -Math.cos(swing));
        const [inX, inY] = turned(-Math.cos(swing), Math.sin(swing));
        const halfWidth = (DOOR_WIDTH / 2) * CM;

        return {
            x: hingeX * CM + alongX * halfWidth + (inX * LEAF_THICKNESS) / 2,
            z: hingeY * CM + alongY * halfWidth + (inY * LEAF_THICKNESS) / 2,
            halfWidth,
            halfDepth: LEAF_THICKNESS / 2,
            cos: alongX,
            sin: alongY,
            top: Infinity,
        };
    };

    const doorAt = new THREE.Vector3(
        doorwayX * CM,
        (DOOR_HEIGHT / 2) * CM,
        doorwayY * CM,
    );

    return {
        object,
        colliders: () => [leaf(), tableCollider],
        movingAt: () =>
            ringingFor > 0 || (isOpening ? open < 1 : open > 0)
                ? [...movedAt, doorAt]
                : movedAt,
        isOpening: () => isOpening,
        doorAt,
        phoneAt: () => phone.object.getWorldPosition(new THREE.Vector3()),
        update: (player, seconds) => {
            let happened: PassageEvent | null = null;
            movedAt = takenFrom ? [takenFrom] : [];
            takenFrom = null;
            const toTable = Math.hypot(
                player.x - tableX * CM,
                player.y - tableY * CM,
            );
            const isAtTable = toTable < TABLE_REACH && isInBooth(player);

            if (
                phoneIs === 'hidden' &&
                !wasNearThePhone &&
                Math.hypot(player.x - phoneX * CM, player.y - phoneY * CM) <
                    NEAR_THE_PHONE
            ) {
                wasNearThePhone = true;
                happened = hidingPlace.isUnderneath
                    ? 'phoneNearUnderneath'
                    : 'phoneNear';
            }

            if (phoneIs === 'carried' && isAtTable) {
                phoneIs = 'placed';
                putOnTable();
                ringingFor = RING_SECONDS;
                movedAt.push(
                    phone.object.getWorldPosition(new THREE.Vector3()),
                );
                happened = 'phonePlaced';
            }

            const fromDoorwayX = player.x - doorwayX * CM;
            const fromDoorwayY = player.y - doorwayY * CM;
            const fromDoorway = Math.hypot(fromDoorwayX, fromDoorwayY);
            const isOnRoomSide =
                fromDoorwayX * back.x + fromDoorwayY * back.y > 0;

            if (
                (phoneIs === 'placed' && isAtTable) ||
                (isOnRoomSide && fromDoorway < ROOM_SIDE_REACH)
            ) {
                isOpening = true;
            }

            farFor = fromDoorway > SHUTS_FROM ? farFor + seconds : 0;

            if (farFor > SHUTS_AFTER) {
                isOpening = false;
            }

            open = THREE.MathUtils.clamp(
                open + ((isOpening ? 1 : -1) * seconds) / SWING_SECONDS,
                0,
                1,
            );
            ringingFor = Math.max(ringingFor - seconds, 0);

            // Slow to start and to stop, like something heavy.
            hinge.rotation.y =
                -OPEN_ANGLE * THREE.MathUtils.smootherstep(open, 0, 1);
            // Ringing, the handset rattles on its cradle.
            const rattle =
                ringingFor > 0
                    ? Math.abs(Math.sin(ringingFor * RATTLE_SPEED))
                    : 0;
            phone.handset.position.y = rattle * RATTLE_HEIGHT;
            phone.handset.rotation.z =
                ringingFor > 0 ? (rattle * 2 - 1) * RATTLE_TILT : 0;

            return happened;
        },
        click: (raycaster, scene) => {
            if (phoneIs !== 'hidden') {
                return null;
            }

            const distance = reachOf(raycaster, phoneMiddle, PHONE_HIT_RADIUS);

            if (
                distance === null ||
                isInTheWay(raycaster, scene, phone.object, distance)
            ) {
                return null;
            }

            phoneIs = 'carried';
            // Hidden rather than taken out, so it's still there to dispose.
            phone.object.visible = false;
            takenFrom = phoneMiddle.clone();

            return 'phoneFound';
        },
    };
}
