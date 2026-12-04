import type { Wall } from './sh3d';

/** A corner on the plan (cm). */
type Point = [number, number];

/** Plan centimetres to metres. */
const CM = 0.01;
/** How many ways round you it looks for the walls. */
const LOOKS = 12;
/** A wall further off than this (m) counts as this far: wide open. */
const FARTHEST = 12;
/** A wall lower than this (cm) doesn't keep the sound in. */
const LOWEST_WALL = 180;

type Segment = { ax: number; ay: number; bx: number; by: number };

export type Acoustics = {
    /**
     * How big (m) the space round (x, z) sounds: how far off the walls are
     * on average, looking all round, and no more than `FARTHEST`.
     */
    roomSizeAt: (x: number, z: number) => number;
    /** Whether a wall stands between (x, z) and (toX, toZ), in metres. */
    isWallBetween: (x: number, z: number, toX: number, toZ: number) => boolean;
};

/**
 * What keeps sound in, and out: the plan's walls (a door in one is counted
 * as wall), and the outline of each box you can stand in, a phone booth.
 */
export function buildAcoustics(walls: Wall[], boxes: Point[][]): Acoustics {
    const segments: Segment[] = [
        ...walls
            .filter((wall) => wall.height >= LOWEST_WALL)
            .map((wall) => ({
                ax: wall.xStart,
                ay: wall.yStart,
                bx: wall.xEnd,
                by: wall.yEnd,
            })),
        ...boxes.flatMap((points) =>
            points.map(([ax, ay], i) => {
                const [bx, by] = points[(i + 1) % points.length];

                return { ax, ay, bx, by };
            }),
        ),
    ];

    return {
        roomSizeAt: (x, z) => {
            let total = 0;

            for (let i = 0; i < LOOKS; i++) {
                const angle = (i / LOOKS) * Math.PI * 2;
                total += Math.min(
                    distanceToWall(
                        segments,
                        x / CM,
                        z / CM,
                        Math.cos(angle),
                        Math.sin(angle),
                    ) * CM,
                    FARTHEST,
                );
            }

            return total / LOOKS;
        },
        isWallBetween: (x, z, toX, toZ) => {
            const dx = (toX - x) / CM;
            const dy = (toZ - z) / CM;
            const length = Math.hypot(dx, dy);

            return (
                length > 0 &&
                distanceToWall(
                    segments,
                    x / CM,
                    z / CM,
                    dx / length,
                    dy / length,
                ) < length
            );
        },
    };
}

/**
 * How far (cm) from (x, y), going in direction (dx, dy), the first of the
 * `segments` is: Infinity if none is that way.
 */
function distanceToWall(
    segments: Segment[],
    x: number,
    y: number,
    dx: number,
    dy: number,
): number {
    let nearest = Infinity;

    for (const { ax, ay, bx, by } of segments) {
        const ex = bx - ax;
        const ey = by - ay;
        const across = dx * ey - dy * ex;

        if (Math.abs(across) < 1e-9) {
            continue;
        }

        // Where the way you look crosses the wall: this far along it, and
        // this far (0 to 1) along the wall.
        const along = ((ax - x) * ey - (ay - y) * ex) / across;
        const onWall = ((ax - x) * dy - (ay - y) * dx) / across;

        if (along > 0 && onWall >= 0 && onWall <= 1 && along < nearest) {
            nearest = along;
        }
    }

    return nearest;
}
