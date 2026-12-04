import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvas2d } from './canvas';
import { seededRandom } from './city';
import type { Home, Piece, Room, Wall } from './sh3d';

/**
 * The open office's ceiling, as in the real office: bare concrete with beams,
 * white acoustic panels hung below it in pairs, long louvred light strips in
 * the gaps between the pairs, and perforated cable trays and pipes running
 * above. Walled rooms keep their own ceiling. Ported from the office in
 * php-game-threejs. Built in plan centimetres (plan y is the scene's z) and
 * scaled to metres as a whole.
 */

const CM = 0.01;

/** An acoustic panel, along x and along y. */
const PANEL: [number, number] = [170, 120];
/** Between two panels in a row. */
const PANEL_GAP = 20;
/** Between the two panels of a pair, where the lights run. */
const LIGHT_GAP = 36;
/** Between one pair and the next. */
const SERVICE_GAP = 54;
/** How far the panels hang below the concrete. */
export const PANEL_DROP = 32;
const LIGHT_LENGTH = 150;
const LIGHT_DROP = 26;
/** A cable tray across the ceiling every this many panels. */
const TRAY_EVERY = 4;
/** And a concrete beam every this many pairs. */
const BEAM_EVERY = 3;
/** Kept free round walls, walled rooms and anything reaching up. */
const CLEARANCE = 30;
/**
 * Real lights spread along the light strips. Every light costs on every pixel
 * however far away it is, so keep these few: the strips glow on their own.
 */
const ROW_LIGHTS = 4;
/** Share of a room's edge along walls that makes it a walled room. */
const ENCLOSED = 0.6;
/** Size (cm) of the grid cells the keep-clear points are sorted into. */
const GRID_CELL = 100;
/** One concrete texture tile every this many centimetres. */
const CONCRETE_TILE = 300;

type Point = [number, number];

/** A light strip's glowing underside: its middle and length (cm), along x. */
export type LightStrip = {
    x: number;
    height: number;
    y: number;
    length: number;
};

export type Ceiling = {
    /** In metres, like the scene. */
    object: THREE.Group;
    /** In plan centimetres, for what shines back off the floor. */
    lightStrips: LightStrip[];
};
/** A box as [x, height, y (its centre), width, tall, depth], in centimetres. */
type Box = [number, number, number, number, number, number];

/**
 * Whether a room is walled in (a meeting room, a closed office) rather than a
 * patch of floor drawn round some desks: most of its edge runs along walls.
 */
export function isEnclosed(room: Room, walls: Wall[]): boolean {
    const edge = along(room.points, 20);
    const onWall = edge.filter((point) =>
        walls.some(
            (wall) =>
                segmentDistance(
                    point,
                    [wall.xStart, wall.yStart],
                    [wall.xEnd, wall.yEnd],
                ) <
                wall.thickness / 2 + 12,
        ),
    );

    return onWall.length / Math.max(edge.length, 1) > ENCLOSED;
}

/**
 * Bare concrete over a slab `width` by `depth` metres whose UVs run 0 to 1
 * across it, with a little glow for the light bouncing up off the panels and
 * the desks.
 */
export function concreteMaterial(
    width: number,
    depth: number,
): THREE.MeshLambertMaterial {
    const texture = concreteTexture();
    texture.repeat.set(
        width / (CONCRETE_TILE * CM),
        depth / (CONCRETE_TILE * CM),
    );

    return new THREE.MeshLambertMaterial({
        map: texture,
        emissive: 0xffd2a8,
        emissiveMap: texture,
        emissiveIntensity: 0.18,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 2,
    });
}

/** The panels, lights, trays, beams and pipes under the concrete. */
export function buildCeiling(home: Home): Ceiling {
    const group = new THREE.Group();
    const top = home.wallHeight;
    const [minX, maxX, minY, maxY] = planBounds(home.walls);
    const walled = home.rooms.filter(
        (room) => room.points.length >= 3 && isEnclosed(room, home.walls),
    );

    // What the ceiling has to keep clear of, as points every 10 cm, each with
    // how far round it to keep clear.
    const reachingUp = home.pieces.filter(
        (piece) =>
            piece.isVisible &&
            piece.elevation + piece.height > top - PANEL_DROP - 10,
    );
    const blockers: Array<[number, number, number]> = [
        ...home.walls.flatMap((wall) =>
            along(
                [
                    [wall.xStart, wall.yStart],
                    [wall.xEnd, wall.yEnd],
                ],
                10,
                false,
            ).map(([x, y]): [number, number, number] => [
                x,
                y,
                wall.thickness / 2 + (Math.abs(wall.arcExtent) > 1e-3 ? 35 : 0),
            ]),
        ),
        ...walled.flatMap((room) =>
            along(room.points, 10).map(([x, y]): [number, number, number] => [
                x,
                y,
                0,
            ]),
        ),
        ...reachingUp.flatMap((piece) =>
            [...along(corners(piece), 10), [piece.x, piece.y] as Point].map(
                ([x, y]): [number, number, number] => [x, y, 0],
            ),
        ),
    ];

    // Bucketed on a grid, so a check only looks at the points near it.
    const cellOf = (at: number): number => Math.floor(at / GRID_CELL);
    const grid = new Map<string, Array<[number, number, number]>>();
    let widestReach = 0;

    for (const blocker of blockers) {
        const key = `${cellOf(blocker[0])},${cellOf(blocker[1])}`;
        const cell = grid.get(key) ?? [];
        cell.push(blocker);
        grid.set(key, cell);
        widestReach = Math.max(widestReach, blocker[2]);
    }

    /** Whether the plan rectangle x0..x1, y0..y1 is clear of all that. */
    const isClear = (
        x0: number,
        x1: number,
        y0: number,
        y1: number,
    ): boolean => {
        if (
            x0 < minX + CLEARANCE ||
            x1 > maxX - CLEARANCE ||
            y0 < minY + CLEARANCE ||
            y1 > maxY - CLEARANCE
        ) {
            return false;
        }

        if (
            walled.some((room) =>
                isInside([(x0 + x1) / 2, (y0 + y1) / 2], room.points),
            )
        ) {
            return false;
        }

        const margin = CLEARANCE + widestReach;

        for (let cx = cellOf(x0 - margin); cx <= cellOf(x1 + margin); cx++) {
            for (
                let cy = cellOf(y0 - margin);
                cy <= cellOf(y1 + margin);
                cy++
            ) {
                const isBlocked = (grid.get(`${cx},${cy}`) ?? []).some(
                    ([x, y, reach]) =>
                        x > x0 - CLEARANCE - reach &&
                        x < x1 + CLEARANCE + reach &&
                        y > y0 - CLEARANCE - reach &&
                        y < y1 + CLEARANCE + reach,
                );

                if (isBlocked) {
                    return false;
                }
            }
        }

        return true;
    };

    /** The clear stretches [from, to] of a band `width` wide along a line. */
    const runs = (
        isAcross: boolean,
        fixed: number,
        width: number,
        from: number,
        to: number,
    ): Array<[number, number]> => {
        const out: Array<[number, number]> = [];
        let start: number | null = null;

        for (let at = from; at <= to; at += 20) {
            const isOk = isAcross
                ? isClear(at, at + 20, fixed - width / 2, fixed + width / 2)
                : isClear(fixed - width / 2, fixed + width / 2, at, at + 20);

            if (isOk && start === null) {
                start = at;
            }

            if ((!isOk || at + 20 > to) && start !== null) {
                if (at - start > 100) {
                    out.push([start, isOk ? at + 20 : at]);
                }

                start = null;
            }
        }

        return out;
    };

    // The panels in pairs, and the light strips between the two of each pair.
    const panels: Box[] = [];
    const lights: Box[] = [];
    const housings: Box[] = [];
    const stepX = PANEL[0] + PANEL_GAP;
    const stepY = PANEL[1] * 2 + LIGHT_GAP + SERVICE_GAP;
    const panelHeight = top - PANEL_DROP - 2;
    const lightHeight = top - LIGHT_DROP;
    const pairRows: number[] = [];

    for (let y = minY + 60; y + PANEL[1] * 2 + LIGHT_GAP < maxY; y += stepY) {
        pairRows.push(y);

        for (let x = minX + 60; x + PANEL[0] < maxX; x += stepX) {
            const hasNorth = isClear(x, x + PANEL[0], y, y + PANEL[1]);
            const hasSouth = isClear(
                x,
                x + PANEL[0],
                y + PANEL[1] + LIGHT_GAP,
                y + PANEL[1] * 2 + LIGHT_GAP,
            );

            if (hasNorth) {
                panels.push([
                    x + PANEL[0] / 2,
                    panelHeight,
                    y + PANEL[1] / 2,
                    PANEL[0],
                    4,
                    PANEL[1],
                ]);
            }

            if (hasSouth) {
                panels.push([
                    x + PANEL[0] / 2,
                    panelHeight,
                    y + PANEL[1] * 1.5 + LIGHT_GAP,
                    PANEL[0],
                    4,
                    PANEL[1],
                ]);
            }

            const lightX = x + PANEL[0] / 2;
            const lightY = y + PANEL[1] + LIGHT_GAP / 2;

            if (
                (hasNorth || hasSouth) &&
                isClear(
                    lightX - LIGHT_LENGTH / 2,
                    lightX + LIGHT_LENGTH / 2,
                    lightY - 6,
                    lightY + 6,
                )
            ) {
                housings.push([
                    lightX,
                    lightHeight + 3,
                    lightY,
                    LIGHT_LENGTH,
                    6,
                    12,
                ]);
                lights.push([
                    lightX,
                    lightHeight - 0.2,
                    lightY,
                    LIGHT_LENGTH - 4,
                    0.5,
                    9,
                ]);
            }
        }
    }

    // The panels glow a little: the strips between them light them up.
    group.add(
        boxes(
            panels,
            new THREE.MeshLambertMaterial({
                color: 0xdcd8d0,
                emissive: 0x2e2620,
            }),
        ),
        boxes(
            housings,
            new THREE.MeshPhongMaterial({
                color: 0xc9ccce,
                shininess: 40,
            }),
        ),
        boxes(lights, new THREE.MeshBasicMaterial({ map: louvreTexture() })),
    );

    // Cable trays across, above the panels.
    const trays: Box[] = [];

    for (let i = TRAY_EVERY; minX + 60 + i * stepX < maxX; i += TRAY_EVERY) {
        const x = minX + 60 + i * stepX - PANEL_GAP / 2;

        for (const [from, to] of runs(false, x, 30, minY, maxY)) {
            trays.push([x, top - 14, (from + to) / 2, 30, 6, to - from]);
        }
    }

    const trayTexture = perforatedTexture();
    trayTexture.repeat.set(4, 40);
    group.add(
        boxes(trays, new THREE.MeshLambertMaterial({ map: trayTexture })),
    );

    // Concrete beams across, between the pairs.
    const beams: Box[] = [];

    pairRows.forEach((y, i) => {
        if (i % BEAM_EVERY !== BEAM_EVERY - 1) {
            return;
        }

        const beamY = y - SERVICE_GAP / 2;

        for (const [from, to] of runs(true, beamY, 30, minX, maxX)) {
            beams.push([(from + to) / 2, top - 15, beamY, to - from, 30, 30]);
        }
    });

    if (beams.length > 0) {
        group.add(concreteBoxes(beams));
    }

    // Two pipes along the north side, by the windows.
    const pipeMaterial = new THREE.MeshPhongMaterial({
        color: 0xd7d9db,
        shininess: 60,
    });

    for (const [offset, radius, drop] of [
        [45, 7, 20],
        [70, 4, 12],
    ]) {
        const y = minY + offset;

        for (const [from, to] of runs(true, y, radius * 2, minX, maxX)) {
            const pipe = new THREE.Mesh(
                new THREE.CylinderGeometry(radius, radius, to - from, 12),
                pipeMaterial,
            );
            pipe.rotation.z = Math.PI / 2;
            pipe.position.set((from + to) / 2, top - drop, y);
            group.add(pipe);
        }
    }

    // A few real lights along the strips, so they light the desks. A strip
    // only shines down, so these are wide spots aimed at the floor: a point
    // light would throw a bright ball onto the ceiling right above it.
    const count = Math.min(ROW_LIGHTS, lights.length);

    for (let i = 0; i < count; i++) {
        const [x, height, y] =
            lights[Math.floor(((i + 0.5) * lights.length) / count)];
        const light = new THREE.SpotLight(
            0xffbe7a,
            6,
            9,
            THREE.MathUtils.degToRad(75),
            1,
            2,
        );
        light.position.set(x, height - 2, y);
        light.target.position.set(x, 0, y);
        group.add(light, light.target);
    }

    group.scale.setScalar(CM);

    return {
        object: group,
        lightStrips: lights.map(([x, height, y, length]) => ({
            x,
            height,
            y,
            length,
        })),
    };
}

/** Many boxes of one kind as one InstancedMesh. */
function boxes(list: Box[], material: THREE.Material): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1),
        material,
        Math.max(1, list.length),
    );
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();

    list.forEach(([x, height, y, width, tall, depth], i) =>
        mesh.setMatrixAt(
            i,
            matrix.compose(
                new THREE.Vector3(x, height, y),
                turn,
                new THREE.Vector3(width, tall, depth),
            ),
        ),
    );
    mesh.count = list.length;

    return mesh;
}

/**
 * Boxes of bare concrete, the texture at its own size on every face however
 * long the box is: a unit box stretched along a beam would smear it into
 * streaks.
 */
function concreteBoxes(list: Box[]): THREE.Mesh {
    const geometries = list.map(([x, height, y, width, tall, depth]) => {
        const box = new THREE.BoxGeometry(width, tall, depth);
        const uv = box.getAttribute('uv');
        // How far (cm) u and v run across each face: ±x, ±y, ±z in turn,
        // four corners each.
        const faces: Array<[number, number]> = [
            [depth, tall],
            [depth, tall],
            [width, depth],
            [width, depth],
            [width, tall],
            [width, tall],
        ];

        for (let i = 0; i < uv.count; i++) {
            const [across, up] = faces[Math.floor(i / 4)];
            uv.setXY(
                i,
                (uv.getX(i) * across) / CONCRETE_TILE,
                (uv.getY(i) * up) / CONCRETE_TILE,
            );
        }

        return box.translate(x, height, y);
    });
    // The UVs already count in tiles: one tile a UV.
    const material = concreteMaterial(CONCRETE_TILE * CM, CONCRETE_TILE * CM);
    material.polygonOffset = false;

    return new THREE.Mesh(mergeGeometries(geometries), material);
}

/** Bare concrete: grey with blotches and the marks of its casting boards. */
function concreteTexture(): THREE.CanvasTexture {
    const size = 256;
    const { canvas, context } = canvas2d(size, size);
    const random = seededRandom(5);

    context.fillStyle = '#8d8b86';
    context.fillRect(0, 0, size, size);

    for (let i = 0; i < 900; i++) {
        const shade = 110 + random() * 60;
        context.fillStyle = `rgba(${shade}, ${shade - 2}, ${shade - 6}, ${0.05 + random() * 0.08})`;
        context.beginPath();
        context.arc(
            random() * size,
            random() * size,
            2 + random() * 14,
            0,
            Math.PI * 2,
        );
        context.fill();
    }

    context.strokeStyle = 'rgba(60, 58, 54, 0.18)';

    for (let y = 0; y < size; y += 32) {
        context.beginPath();
        context.moveTo(0, y + 0.5);
        context.lineTo(size, y + 0.5);
        context.stroke();
    }

    return repeating(new THREE.CanvasTexture(canvas));
}

/** A light's diffuser: bright, with the cross bars of its louvre. */
function louvreTexture(): THREE.CanvasTexture {
    const { canvas, context } = canvas2d(16, 128);

    context.fillStyle = '#fffaf0';
    context.fillRect(0, 0, 16, 128);
    context.fillStyle = '#b8b4aa';

    for (let y = 0; y < 128; y += 8) {
        context.fillRect(0, y, 16, 2);
    }

    context.fillRect(0, 0, 2, 128);
    context.fillRect(14, 0, 2, 128);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    return texture;
}

/** Perforated metal, for the cable trays. */
function perforatedTexture(): THREE.CanvasTexture {
    const { canvas, context } = canvas2d(32, 32);

    context.fillStyle = '#b9bcbf';
    context.fillRect(0, 0, 32, 32);
    context.fillStyle = '#5c6064';

    for (let x = 4; x < 32; x += 8) {
        for (let y = 4; y < 32; y += 8) {
            context.fillRect(x - 1, y - 1, 3, 3);
        }
    }

    return repeating(new THREE.CanvasTexture(canvas));
}

function repeating(texture: THREE.CanvasTexture): THREE.CanvasTexture {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;

    return texture;
}

/** The plan's outline: [minX, maxX, minY, maxY] of its walls. */
export function planBounds(walls: Wall[]): [number, number, number, number] {
    const xs = walls.flatMap((wall) => [wall.xStart, wall.xEnd]);
    const ys = walls.flatMap((wall) => [wall.yStart, wall.yEnd]);

    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
}

/** A piece's outline seen from above. */
export function corners(piece: Piece): Point[] {
    const cos = Math.cos(piece.angle);
    const sin = Math.sin(piece.angle);
    const halfWidth = piece.width / 2;
    const halfDepth = piece.depth / 2;

    return (
        [
            [-halfWidth, -halfDepth],
            [halfWidth, -halfDepth],
            [halfWidth, halfDepth],
            [-halfWidth, halfDepth],
        ] as Point[]
    ).map(([x, y]): Point => [
        piece.x + x * cos - y * sin,
        piece.y + x * sin + y * cos,
    ]);
}

/** Points every `step` cm along the edges of an outline (closed) or a line. */
function along(points: Point[], step: number, isClosed = true): Point[] {
    const out: Point[] = [];
    const count = isClosed ? points.length : points.length - 1;

    for (let i = 0; i < count; i++) {
        const [ax, ay] = points[i];
        const [bx, by] = points[(i + 1) % points.length];
        const pieces = Math.max(
            1,
            Math.ceil(Math.hypot(bx - ax, by - ay) / step),
        );

        for (let k = 0; k <= pieces; k++) {
            out.push([
                ax + ((bx - ax) * k) / pieces,
                ay + ((by - ay) * k) / pieces,
            ]);
        }
    }

    return out;
}

/** How far `p` is from the line from `a` to `b`, in their units. */
export function segmentDistance(
    [px, py]: Point,
    [ax, ay]: Point,
    [bx, by]: Point,
): number {
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(
        0,
        Math.min(
            1,
            ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1),
        ),
    );

    return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

export function isInside([px, py]: Point, points: Point[]): boolean {
    let isIn = false;

    points.forEach(([ax, ay], i) => {
        const [bx, by] = points[(i + 1) % points.length];

        if (
            ay > py !== by > py &&
            px < ax + ((py - ay) * (bx - ax)) / (by - ay)
        ) {
            isIn = !isIn;
        }
    });

    return isIn;
}
