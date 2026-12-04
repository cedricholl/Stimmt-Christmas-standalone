import * as THREE from 'three';
import { planBounds } from './ceiling';
import type { Present } from './presents';
import type { Home, Piece, Wall } from './sh3d';
import { CANDLE_HEIGHT, TOY_SIZE } from './toys';
import type { Toy, ToyKind } from './toys';

/**
 * Toys and presents all over the office. Along the walls, every so often, a
 * little scene on the floor: a pile of presents, a big present, or a toy
 * with presents beside it. Only where it fits clear of furniture, walls and
 * the swing of doors, and leaves room to walk past. None of it is solid:
 * you walk over it. On tables and the bar: a few candles, and a small present
 * or toy or two, as on desks, some of which get a candle too. A row of them
 * along every board of the open shelving. And on some monitors, a Santa hat.
 * In plan centimetres.
 */

/**
 * A scene on the floor is a rectangle along its wall, this long either way of
 * its middle and this deep either way, this far from the wall's face.
 */
const SPOT_ALONG = 55;
const SPOT_DEEP = 32;
const WALL_GAP = 3;
/** Between two tries along a wall (cm), and the chance each one gets one. */
const SPOT_STEP = 80;
const SPOT_CHANCE = 0.7;
/** Kept free in front of a scene, to walk past it. */
const PASSAGE = 70;
/**
 * Further out from the wall a scene may stand, to get past what's low along
 * it: a radiator, a skirting cupboard. Tried nearest first.
 */
const FURTHER_OUT = [0, 12, 24];
/**
 * Scenes out on the open floor: tried on a grid this wide (cm), shifted a
 * little, each this often, and only with this much free all round it.
 */
const OPEN_STEP = 100;
const OPEN_SHIFT = 30;
const OPEN_CHANCE = 0.7;
const OPEN_CLEARANCE = 60;
/** An open-floor scene is smaller than one against a wall. */
const OPEN_ALONG = 45;
const OPEN_DEEP = 30;
/** Kept free round a door, beyond its width, for its swing and its way. */
const DOOR_CLEARANCE = 30;

/** Desks and other tables (by name) that get something on top. */
const TABLE = /^(bureau|bar)$|tafel/i;
const NOT_A_TABLE = /wastafel/i;

/**
 * Open shelving units (by name) whose boards get a row of things. Where each
 * board's top is, as a share of the unit's height: as in the wooden rack's
 * model, whose boards are evenly spread up it.
 */
export const SHELF_UNIT = /stellingkast/i;
const SHELF_BOARD_TOPS = [0.042, 0.218, 0.39, 0.59, 0.79];
/** A board is this thick (of the unit's height), and the top one's headroom. */
const SHELF_BOARD_THICKNESS = 0.01;
const TOP_BOARD_HEADROOM = 50;
/** Kept clear (cm) at each end of a board, and between two things on it. */
const SHELF_BOARD_END = 8;
const SHELF_GAP = 5;
/** Of a board's clear height, how much a thing on it may fill. */
const SHELF_FILL = 0.75;
/** Which board (from the bottom) gets the three candles. */
const CANDLE_BOARD = 2;

/**
 * On a shelf: a present (null) or a toy, how big it is at scale 1 (cm), and
 * how often it comes up.
 */
const ON_SHELVES: Array<[ToyKind | null, number, number]> = [
    [null, 30, 4],
    ['teddy', 32, 2],
    ['nutcracker', 47, 1.5],
    ['snowman', 76, 1],
    ['drum', 22, 1],
    ['train', 26, 1],
    ['blocks', 20, 1],
    ['gingerbread', 2, 0.6],
];
/** ON_SHELVES as pick() takes them. */
const SHELF_CHOICES: Array<
    readonly [readonly [ToyKind | null, number], number]
> = ON_SHELVES.map(([kind, tall, weight]) => [[kind, tall] as const, weight]);
/** A desk gets something this often; other tables a few things. */
const DESK_CHANCE = 0.8;
/**
 * Candles stand in threes. A desk gets a single one this often; another
 * table a three for each this much top (cm²), at least one.
 */
const DESK_CANDLE_CHANCE = 0.3;
const TABLE_ROOM_PER_CANDLES = 12000;
/** Three candles of three heights, around their middle (cm). */
const CANDLE_THREE: Array<[number, number, number]> = [
    [-3.8, -2, 1.3],
    [3.8, -1.5, 1],
    [0, 3.8, 0.75],
];
const CANDLE_THREE_REACH = 9;
/** A table other than a desk gets one thing per this much top (cm²). */
const TABLE_ROOM_EACH = 3500;
const TABLE_MOST = 9;
/** Kept free (cm) round the edge of a table top. */
const TABLE_EDGE = 4;
/**
 * Where a thing on a table needs the top under it, as shares of how far
 * round it reaches: its middle and eight points round that. All of them
 * within this much (cm) of each other, or it isn't flat there.
 */
const UNDER_A_THING: Array<[number, number]> = [
    [0, 0],
    ...Array.from({ length: 8 }, (_, i): [number, number] => [
        Math.cos((i * Math.PI) / 4),
        Math.sin((i * Math.PI) / 4),
    ]),
];
const LEVEL = 1;

const MONITOR = /^monitor$/i;
const HAT_CHANCE = 0.4;

/**
 * How high (cm) a piece's model is over a spot on the plan, or null where
 * none of it is: a table's top, or the vase its model has standing on it.
 */
export type TopOf = (piece: Piece, x: number, y: number) => number | null;

/** Something on the plan seen from above: a rectangle, turned. */
export type Area = {
    x: number;
    y: number;
    halfWidth: number;
    halfDepth: number;
    cos: number;
    sin: number;
};

export type Scattered = {
    presents: Present[];
    toys: Toy[];
    /** Where each candle's flame burns (cm): plan x and y, and its height. */
    flames: Array<{ x: number; y: number; elevation: number }>;
    /**
     * The warm light each candle, or three, throws on what it stands on: its
     * middle and that surface's height (cm), and how far it may spread
     * without going over the edge.
     */
    candleLight: Array<{
        x: number;
        y: number;
        elevation: number;
        reach: number;
    }>;
};

/** A scene's kind, and how often it comes up against the others. */
const SCENES: Array<[Scene, number]> = [
    ['pile', 4],
    ['bigPresent', 2.5],
    ['rockingHorse', 1],
    ['snowman', 1.2],
    ['nutcrackers', 1],
    ['teddy', 1.5],
    ['train', 1.5],
    ['drum', 1],
    ['candyCanes', 1],
];

type Scene =
    | 'pile'
    | 'bigPresent'
    | 'rockingHorse'
    | 'snowman'
    | 'nutcrackers'
    | 'teddy'
    | 'train'
    | 'drum'
    | 'candyCanes';

/** On a table top: a present (null) or a toy, at a scale, and how often. */
const ON_TABLES: Array<[ToyKind | null, number, number]> = [
    [null, 1, 4],
    ['teddy', 0.5, 1],
    ['gingerbread', 1, 2],
    ['blocks', 0.6, 1],
    ['snowman', 0.3, 1],
    ['nutcracker', 0.5, 1],
    ['drum', 0.5, 0.7],
    ['train', 0.45, 0.7],
    ['candyCanes', 0.3, 0.5],
];
/** ON_TABLES as pick() takes them. */
const TABLE_CHOICES: Array<
    readonly [readonly [ToyKind | null, number], number]
> = ON_TABLES.map(([kind, scale, weight]) => [[kind, scale] as const, weight]);

export function scatterToys(
    home: Home,
    doors: Piece[],
    keepClear: Area[],
    topOf: TopOf,
    random: () => number,
): Scattered {
    const scattered: Scattered = {
        presents: [],
        toys: [],
        flames: [],
        candleLight: [],
    };

    for (const spot of floorSpots(home, doors, keepClear, random)) {
        fillSpot(
            spot,
            pick(SCENES, random),
            random,
            scattered.presents,
            scattered.toys,
        );
    }

    onTables(home, topOf, random, scattered);
    onShelfUnits(home, random, scattered);
    hatsOnMonitors(home, random, scattered.toys);

    return scattered;
}

/** A place on the floor for a scene, and its way along the wall and out. */
type Spot = {
    area: Area;
    along: [number, number];
    out: [number, number];
};

/**
 * Tries a spot every so often along both faces of every wall, keeping each
 * that is indoors, clear of everything and of the other spots, and that
 * leaves room in front of it to walk past. Then out on the open floor,
 * wherever there is room to walk all round one.
 */
function floorSpots(
    home: Home,
    doors: Piece[],
    keepClear: Area[],
    random: () => number,
): Spot[] {
    const [minX, maxX, minY, maxY] = planBounds(home.walls);
    const isIndoors = ({ x, y }: Area): boolean =>
        x > minX && x < maxX && y > minY && y < maxY;
    const straightWalls = home.walls.filter(
        (wall) => Math.abs(wall.arcExtent) < 1e-3,
    );
    const obstacles: Area[] = [
        ...home.pieces
            .filter(
                (piece) =>
                    piece.isVisible &&
                    piece.height > 3 &&
                    piece.elevation < (piece.isDoorOrWindow ? 30 : 100),
            )
            .map(areaOf),
        ...straightWalls.map(wallArea),
        ...doors.map((door) => ({
            ...areaOf(door),
            halfWidth: door.width / 2 + DOOR_CLEARANCE,
            halfDepth: door.width + DOOR_CLEARANCE,
        })),
        ...keepClear,
    ];
    const spots: Spot[] = [];
    const passages: Area[] = [];

    for (const wall of straightWalls) {
        const length = Math.hypot(
            wall.xEnd - wall.xStart,
            wall.yEnd - wall.yStart,
        );
        const ux = (wall.xEnd - wall.xStart) / length;
        const uy = (wall.yEnd - wall.yStart) / length;

        for (const side of [1, -1]) {
            const nx = uy * side;
            const ny = -ux * side;
            const off = wall.thickness / 2 + WALL_GAP + SPOT_DEEP;

            for (
                let at = SPOT_ALONG + 10;
                at <= length - SPOT_ALONG - 10;
                at += SPOT_STEP
            ) {
                if (random() > SPOT_CHANCE) {
                    continue;
                }

                const spot = FURTHER_OUT.map((further) => {
                    const x = wall.xStart + ux * at + nx * (off + further);
                    const y = wall.yStart + uy * at + ny * (off + further);
                    const area: Area = {
                        x,
                        y,
                        halfWidth: SPOT_ALONG,
                        halfDepth: SPOT_DEEP,
                        cos: ux,
                        sin: uy,
                    };
                    const ahead = SPOT_DEEP + PASSAGE / 2;
                    const passage: Area = {
                        ...area,
                        x: x + nx * ahead,
                        y: y + ny * ahead,
                        halfDepth: PASSAGE / 2,
                    };

                    return { area, passage };
                }).find(
                    ({ area, passage }) =>
                        isIndoors(area) &&
                        isIndoors(passage) &&
                        !obstacles.some(
                            (obstacle) =>
                                overlaps(obstacle, area) ||
                                overlaps(obstacle, passage),
                        ) &&
                        !spots.some(
                            (kept) =>
                                overlaps(kept.area, area) ||
                                overlaps(kept.area, passage),
                        ) &&
                        !passages.some((kept) => overlaps(kept, area)),
                );

                if (!spot) {
                    continue;
                }

                const { area, passage } = spot;
                spots.push({ area, along: [ux, uy], out: [nx, ny] });
                passages.push(passage);
            }
        }
    }

    for (let x = minX + OPEN_STEP / 2; x < maxX; x += OPEN_STEP) {
        for (let y = minY + OPEN_STEP / 2; y < maxY; y += OPEN_STEP) {
            if (random() > OPEN_CHANCE) {
                continue;
            }

            const turn = random() * Math.PI * 2;
            const area: Area = {
                x: x + (random() - 0.5) * OPEN_SHIFT * 2,
                y: y + (random() - 0.5) * OPEN_SHIFT * 2,
                halfWidth: OPEN_ALONG,
                halfDepth: OPEN_DEEP,
                cos: Math.cos(turn),
                sin: Math.sin(turn),
            };
            const room: Area = {
                ...area,
                halfWidth: OPEN_ALONG + OPEN_CLEARANCE,
                halfDepth: OPEN_DEEP + OPEN_CLEARANCE,
            };

            if (
                !isIndoors(area) ||
                obstacles.some((obstacle) => overlaps(obstacle, room)) ||
                spots.some((spot) => overlaps(spot.area, room)) ||
                passages.some((kept) => overlaps(kept, area))
            ) {
                continue;
            }

            spots.push({
                area,
                along: [area.cos, area.sin],
                out: [-area.sin, area.cos],
            });
        }
    }

    return spots;
}

/**
 * Sets out a scene in its spot. In the spot's own terms: `a` along the wall
 * from its middle, `b` out from the wall.
 */
function fillSpot(
    { area, along: [ux, uy], out: [nx, ny] }: Spot,
    scene: Scene,
    random: () => number,
    presents: Present[],
    toys: Toy[],
): void {
    const facing = Math.atan2(-nx, ny);
    const sideways = Math.atan2(-ux, uy);
    const jiggle = (by: number): number => (random() - 0.5) * by;
    const toy = (
        kind: ToyKind,
        a: number,
        b: number,
        angle: number,
        scale = 1,
        isTurnedRound = false,
    ): void => {
        toys.push({
            kind,
            x: area.x + ux * a + nx * b,
            y: area.y + uy * a + ny * b,
            elevation: 0,
            angle: angle + (isTurnedRound ? Math.PI : 0) + jiggle(0.5),
            scale,
        });
    };
    /** A present about `size` across; returns its height, to stack on. */
    const present = (
        a: number,
        b: number,
        size: number,
        elevation = 0,
    ): number => {
        const height = size * (0.6 + random() * 0.6);
        presents.push({
            x: area.x + ux * a + nx * b,
            y: area.y + uy * a + ny * b,
            elevation,
            width: size * (0.8 + random() * 0.4),
            depth: size * (0.8 + random() * 0.4),
            height,
            angle: facing + jiggle(0.8),
        });

        return height;
    };
    /** A few presents either side, as far as `from` out along the wall. */
    const besides = (from: number): void => {
        for (const sign of [-1, 1]) {
            if (random() < 0.8) {
                present(
                    sign * (from + 8 + jiggle(4)),
                    jiggle(14),
                    16 + random() * 6,
                );
            }
        }
    };

    switch (scene) {
        case 'pile': {
            const slots = [-38, -13, 13, 38]
                .flatMap((a) => [-12, 12].map((b) => [a, b]))
                .filter(() => random() < 0.6);

            for (const [a, b] of slots.length > 1
                ? slots
                : [
                      [-13, 0],
                      [13, 0],
                  ]) {
                const size = 16 + random() * 10;
                const height = present(a + jiggle(4), b + jiggle(4), size);

                if (random() < 0.3) {
                    present(a, b, size * 0.6, height);
                }
            }

            break;
        }

        case 'bigPresent': {
            const size = 36 + random() * 10;
            const height = present(jiggle(10), 0, size);
            present(0, 0, size * 0.55, height);
            besides(30);

            break;
        }

        case 'rockingHorse':
            toy('rockingHorse', 0, 0, sideways, 1, random() < 0.5);
            break;

        case 'snowman':
            toy('snowman', 0, 0, facing);
            besides(26);
            break;

        case 'nutcrackers':
            toy('nutcracker', -24, 0, facing, 1.2);
            toy('nutcracker', 24, 0, facing, 1.2);
            present(0, 0, 18);
            break;

        case 'teddy':
            toy('teddy', 0, 0, facing, 1.3);
            besides(26);
            break;

        case 'train':
            toy('train', -12, 0, sideways);
            toy('blocks', 36, 0, facing);
            break;

        case 'drum':
            toy('drum', -24, 0, facing);
            toy('teddy', 20, 0, facing);
            break;

        case 'candyCanes':
            toy('candyCanes', 0, 0, facing);
            besides(24);
            break;
    }
}

/**
 * A few small things on each desk, table and the bar, each where it fits:
 * clear of the edge, of what stands on it already and of each other.
 */
function onTables(
    home: Home,
    topOf: TopOf,
    random: () => number,
    { presents, toys, flames, candleLight }: Scattered,
): void {
    const tables = home.pieces.filter(
        (piece) =>
            piece.isVisible &&
            piece.elevation < 10 &&
            TABLE.test(piece.name) &&
            !NOT_A_TABLE.test(piece.name),
    );

    for (const table of tables) {
        const top = table.elevation + table.height;
        const isDesk = /^bureau$/i.test(table.name);
        const tableRoom = table.width * table.depth;
        const wanted = isDesk
            ? Number(random() < DESK_CHANCE) + Number(random() < 0.25)
            : THREE.MathUtils.clamp(
                  Math.round(tableRoom / TABLE_ROOM_EACH),
                  2,
                  TABLE_MOST,
              );
        const candles = isDesk
            ? Number(random() < DESK_CANDLE_CHANCE)
            : Math.max(1, Math.round(tableRoom / TABLE_ROOM_PER_CANDLES));
        // What's on the table already, or stands through its top.
        const inTheWay = home.pieces
            .filter(
                (piece) =>
                    piece !== table &&
                    piece.isVisible &&
                    piece.elevation < top + 5 &&
                    piece.elevation + piece.height > top + 1,
            )
            .map(areaOf);
        const tableArea = areaOf(table);

        /**
         * A free place on the table for something this far round, and how
         * high it stands there: on the table's own top, flat all under it,
         * so not over the edge of a round one, nor on what the table's model
         * has standing on it (the vase on the lounge's coffee table). Or
         * null if there's none.
         */
        const findRoom = (
            reach: number,
        ): (Area & { elevation: number }) | null => {
            const roomA = table.width / 2 - reach - TABLE_EDGE;
            const roomB = table.depth / 2 - reach - TABLE_EDGE;

            if (roomA < 0 || roomB < 0) {
                return null;
            }

            const a = (random() * 2 - 1) * roomA;
            const b = (random() * 2 - 1) * roomB;
            const area: Area = {
                ...tableArea,
                x: table.x + tableArea.cos * a - tableArea.sin * b,
                y: table.y + tableArea.sin * a + tableArea.cos * b,
                halfWidth: reach,
                halfDepth: reach,
            };

            if (inTheWay.some((thing) => overlaps(thing, area))) {
                return null;
            }

            const tops = UNDER_A_THING.map(([u, v]) =>
                topOf(table, area.x + u * reach, area.y + v * reach),
            );
            const elevation = tops[0];

            if (
                elevation === null ||
                tops.some(
                    (other) =>
                        other === null || Math.abs(other - elevation) > LEVEL,
                )
            ) {
                return null;
            }

            inTheWay.push(area);

            return { ...area, elevation };
        };
        /** The candles' light on the table round (x, y), up to its edge. */
        const lightUp = (x: number, y: number, elevation: number): void => {
            const dx = x - table.x;
            const dy = y - table.y;
            const a = dx * tableArea.cos + dy * tableArea.sin;
            const b = -dx * tableArea.sin + dy * tableArea.cos;
            candleLight.push({
                x,
                y,
                elevation,
                reach: Math.min(
                    table.width / 2 - Math.abs(a),
                    table.depth / 2 - Math.abs(b),
                ),
            });
        };

        for (
            let attempt = 0, placed = 0;
            attempt < candles * 8 && placed < candles;
            attempt++
        ) {
            const area = findRoom(
                isDesk ? TOY_SIZE.candle[0] : CANDLE_THREE_REACH,
            );

            if (!area) {
                continue;
            }

            if (isDesk) {
                addCandle({ toys, flames }, area.x, area.y, area.elevation, 1);
            } else {
                const turn = random() * Math.PI * 2;
                addCandleThree(
                    { toys, flames },
                    area.x,
                    area.y,
                    area.elevation,
                    turn,
                );
            }

            lightUp(area.x, area.y, area.elevation);
            placed++;
        }

        for (
            let attempt = 0, placed = 0;
            attempt < wanted * 8 && placed < wanted;
            attempt++
        ) {
            const [kind, scale] = pick(TABLE_CHOICES, random);
            const size = 10 + random() * 7;
            const area = findRoom(
                kind ? Math.hypot(...TOY_SIZE[kind]) * scale : size * 0.7,
            );

            if (!area) {
                continue;
            }

            placed++;
            const angle = table.angle + random() * Math.PI * 2;

            if (kind) {
                toys.push({
                    kind,
                    x: area.x,
                    y: area.y,
                    elevation: area.elevation,
                    angle,
                    scale,
                });
            } else {
                presents.push({
                    x: area.x,
                    y: area.y,
                    elevation: area.elevation,
                    width: size,
                    depth: size * (0.7 + random() * 0.5),
                    height: size * (0.6 + random() * 0.5),
                    angle,
                });
            }
        }
    }
}

/**
 * The heights (cm) of a shelving unit's boards' tops, each with the clear
 * height above it, up to the next board or, on the top one, a little more.
 */
export function shelfBoards(
    unit: Piece,
): Array<{ top: number; clear: number }> {
    const tops = SHELF_BOARD_TOPS.map(
        (share) => unit.elevation + unit.height * share,
    );

    return tops.map((top, i) => ({
        top,
        clear:
            i + 1 < tops.length
                ? tops[i + 1] - unit.height * SHELF_BOARD_THICKNESS - top
                : TOP_BOARD_HEADROOM,
    }));
}

/**
 * A row of presents and toys along every board of each shelving unit, each
 * sized to fit under the board above, in the middle of the board's depth so
 * it shows from both sides; on one board, three candles among them.
 */
function onShelfUnits(
    home: Home,
    random: () => number,
    { presents, toys, flames, candleLight }: Scattered,
): void {
    const units = home.pieces.filter(
        (piece) => piece.isVisible && SHELF_UNIT.test(piece.name),
    );

    for (const unit of units) {
        const ux = Math.cos(unit.angle);
        const uy = Math.sin(unit.angle);
        const at = (a: number): [number, number] => [
            unit.x + ux * a,
            unit.y + uy * a,
        ];
        const end = unit.width / 2 - SHELF_BOARD_END;

        shelfBoards(unit).forEach(({ top, clear }, board) => {
            let cursor = -end;
            const room = clear * SHELF_FILL;

            if (board === CANDLE_BOARD) {
                const [x, y] = at(cursor + CANDLE_THREE_REACH);
                const turn = random() * Math.PI * 2;
                addCandleThree({ toys, flames }, x, y, top, turn);

                candleLight.push({
                    x,
                    y,
                    elevation: top,
                    reach: Math.min(
                        unit.depth / 2,
                        cursor + CANDLE_THREE_REACH + unit.width / 2,
                    ),
                });
                cursor += CANDLE_THREE_REACH * 2 + SHELF_GAP;
            }

            for (let attempt = 0; attempt < 12; attempt++) {
                const [kind, tall] = pick(SHELF_CHOICES, random);
                // As big as fits under the board above, never much bigger
                // than the thing is meant to be.
                const scale = Math.min(1, room / tall);
                // A toy too deep for the board (a train) runs along it.
                const isAlong =
                    kind !== null && TOY_SIZE[kind][1] * scale > unit.depth / 2;
                const across = kind
                    ? TOY_SIZE[kind][isAlong ? 1 : 0] * scale
                    : Math.min(room, unit.depth * 0.9) / 2;

                if (scale < 0.35 || cursor + across * 2 > end) {
                    continue;
                }

                const [x, y] = at(cursor + across);
                cursor += across * 2 + SHELF_GAP;

                if (kind) {
                    toys.push({
                        kind,
                        x,
                        y,
                        elevation: top,
                        // Facing out of one side or the other, or along.
                        angle:
                            unit.angle +
                            (isAlong ? Math.PI / 2 : 0) +
                            (random() < 0.5 ? 0 : Math.PI) +
                            (random() - 0.5) * (isAlong ? 0.1 : 0.4),
                        scale,
                    });
                } else {
                    const size = across * 2 * (0.75 + random() * 0.25);
                    presents.push({
                        x,
                        y,
                        elevation: top,
                        width: size,
                        depth: Math.min(size, unit.depth * 0.85),
                        height: Math.min(size * (0.6 + random() * 0.5), room),
                        angle: unit.angle + (random() - 0.5) * 0.3,
                    });
                }
            }
        });
    }
}

/** A candle standing at (x, y), and its flame on top. */
function addCandle(
    { toys, flames }: Pick<Scattered, 'toys' | 'flames'>,
    x: number,
    y: number,
    elevation: number,
    scale: number,
): void {
    toys.push({ kind: 'candle', x, y, elevation, angle: 0, scale });
    flames.push({ x, y, elevation: elevation + CANDLE_HEIGHT * scale + 1 });
}

/** Three candles of three heights round (x, y), turned this far. */
function addCandleThree(
    scattered: Pick<Scattered, 'toys' | 'flames'>,
    x: number,
    y: number,
    elevation: number,
    turn: number,
): void {
    for (const [a, b, scale] of CANDLE_THREE) {
        addCandle(
            scattered,
            x + Math.cos(turn) * a - Math.sin(turn) * b,
            y + Math.sin(turn) * a + Math.cos(turn) * b,
            elevation,
            scale,
        );
    }
}

/** A Santa hat on some monitors, perched on one top corner, leaning out. */
function hatsOnMonitors(home: Home, random: () => number, toys: Toy[]): void {
    for (const monitor of home.pieces) {
        if (
            !monitor.isVisible ||
            !MONITOR.test(monitor.name) ||
            random() > HAT_CHANCE
        ) {
            continue;
        }

        const side = random() < 0.5 ? -1 : 1;
        const a = side * (monitor.width / 2 - 9);
        toys.push({
            kind: 'santaHat',
            x: monitor.x + Math.cos(monitor.angle) * a,
            y: monitor.y + Math.sin(monitor.angle) * a,
            elevation: monitor.elevation + monitor.height - 3,
            angle: monitor.angle,
            scale: 0.8,
            tilt: -side * 0.25,
        });
    }
}

/** A piece's outline seen from above. */
function areaOf(piece: Piece): Area {
    return {
        x: piece.x,
        y: piece.y,
        halfWidth: piece.width / 2,
        halfDepth: piece.depth / 2,
        cos: Math.cos(piece.angle),
        sin: Math.sin(piece.angle),
    };
}

/** A straight wall's outline seen from above. */
function wallArea(wall: Wall): Area {
    const length = Math.hypot(wall.xEnd - wall.xStart, wall.yEnd - wall.yStart);

    return {
        x: (wall.xStart + wall.xEnd) / 2,
        y: (wall.yStart + wall.yEnd) / 2,
        halfWidth: length / 2,
        halfDepth: wall.thickness / 2,
        cos: (wall.xEnd - wall.xStart) / (length || 1),
        sin: (wall.yEnd - wall.yStart) / (length || 1),
    };
}

/** Whether two turned rectangles overlap: no axis of either separates them. */
function overlaps(first: Area, second: Area): boolean {
    const dx = second.x - first.x;
    const dy = second.y - first.y;

    for (const { cos, sin } of [first, second]) {
        for (const [ax, ay] of [
            [cos, sin],
            [-sin, cos],
        ]) {
            if (
                Math.abs(dx * ax + dy * ay) >
                reachAlong(first, ax, ay) + reachAlong(second, ax, ay)
            ) {
                return false;
            }
        }
    }

    return true;
}

/** How far a turned rectangle reaches from its middle along an axis. */
function reachAlong(area: Area, ax: number, ay: number): number {
    return (
        area.halfWidth * Math.abs(area.cos * ax + area.sin * ay) +
        area.halfDepth * Math.abs(-area.sin * ax + area.cos * ay)
    );
}

/** One of the choices, each as likely as its weight. */
function pick<T>(
    choices: Array<readonly [T, number]>,
    random: () => number,
): T {
    const total = choices.reduce((sum, [, weight]) => sum + weight, 0);
    let left = random() * total;

    for (const [choice, weight] of choices) {
        left -= weight;

        if (left <= 0) {
            return choice;
        }
    }

    return choices[choices.length - 1][0];
}
