import { strFromU8, unzipSync } from 'three/examples/jsm/libs/fflate.module.js';

/**
 * Reads a Sweet Home 3D (.sh3d) file: a zip with the plan in Home.xml and each
 * piece of furniture's OBJ model (with its MTL and textures) beside it. Lengths
 * stay in centimetres and in the plan's own axes: x to the east, y to the south.
 */

export type ZipFiles = Record<string, Uint8Array>;

export type Wall = {
    xStart: number;
    yStart: number;
    xEnd: number;
    yEnd: number;
    thickness: number;
    height: number;
    arcExtent: number;
    leftSideColor: number | null;
    rightSideColor: number | null;
    joinsAtStart: boolean;
    joinsAtEnd: boolean;
};

export type Room = {
    points: Array<[number, number]>;
    floorColor: number | null;
    ceilingColor: number | null;
    isFloorVisible: boolean;
    isCeilingVisible: boolean;
};

export type Piece = {
    name: string;
    model: string;
    isDoorOrWindow: boolean;
    isLight: boolean;
    isVisible: boolean;
    x: number;
    y: number;
    elevation: number;
    /** Radians, clockwise seen from above; at 0 the front faces south. */
    angle: number;
    width: number;
    depth: number;
    height: number;
    isMirrored: boolean;
    color: number | null;
    /** Colour overrides per material name of the model. */
    materialColors: Record<string, number>;
    /** 1 is solid; lower lets what's behind show through. */
    opacity: number;
};

export type Home = {
    wallHeight: number;
    walls: Wall[];
    rooms: Room[];
    pieces: Piece[];
    /** The virtual visitor: where the player starts and the way they face. */
    start: { x: number; y: number; yaw: number } | null;
    files: ZipFiles;
};

/**
 * Limits on unpacking a map, so a broken or hostile file fails with an error
 * instead of filling the memory. They hold for the whole map, the zips
 * inside it counted in: a small zip in the map can unpack to a lot, and
 * every model can name one. The office map unpacks to 429 files and 1.8 MB,
 * none of them over 200 kB, so there is plenty of room to spare.
 */
const MAX_UNZIPPED_BYTES = 32 * 1024 * 1024;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 10_000;

/** The map is a zip, and a model in it may be one too; deeper is refused. */
const MAX_ZIP_DEPTH = 1;

/** What's been unpacked of one map so far, its zips inside counted in. */
type Unpacked = { bytes: number; entries: number };

/**
 * For each unpacked zip: how deep it was, what its map has unpacked so far,
 * and the zipped models unpacked from it, each once, however its path is
 * written ("m", "m/", "m//").
 */
const zipInfo = new WeakMap<
    ZipFiles,
    {
        depth: number;
        unpacked: Unpacked;
        models: Map<string, { files: ZipFiles; objPath: string } | null>;
    }
>();

/**
 * Unpacks a zip within the limits above. The sizes come from the zip's own
 * index, and fflate never writes more than that index promises, so a file is
 * refused before any of it is unpacked.
 */
function unzip(data: Uint8Array, depth: number, unpacked: Unpacked): ZipFiles {
    if (depth > MAX_ZIP_DEPTH) {
        throw new Error('The map has zips nested too deep.');
    }

    // A zip refused takes nothing out of the budget: it unpacked nothing.
    const before = { ...unpacked };
    let files: ZipFiles;

    try {
        files = unzipSync(data, {
            filter: (file) => {
                const size = Math.max(file.originalSize, file.size);
                unpacked.entries += 1;
                unpacked.bytes += size;

                if (unpacked.entries > MAX_ZIP_ENTRIES) {
                    throw new Error('The map has too many files in it.');
                }

                if (size > MAX_FILE_BYTES) {
                    throw new Error('The map has a file in it that is too big.');
                }

                if (unpacked.bytes > MAX_UNZIPPED_BYTES) {
                    throw new Error('The map unpacks to too much data.');
                }

                return true;
            },
        });
    } catch (error) {
        Object.assign(unpacked, before);
        throw error;
    }

    zipInfo.set(files, { depth, unpacked, models: new Map() });

    return files;
}

export function readHome(data: ArrayBuffer): Home {
    const files = unzip(new Uint8Array(data), 0, { bytes: 0, entries: 0 });

    if (!files['Home.xml']) {
        throw new Error('Not a Sweet Home 3D file: Home.xml is missing.');
    }

    const xml = new DOMParser().parseFromString(
        strFromU8(files['Home.xml']),
        'application/xml',
    );
    // Broken XML still parses, to an error and whatever came before it: a
    // half map would load as if it were whole.
    if (xml.querySelector('parsererror')) {
        throw new Error('Not a Sweet Home 3D file: Home.xml is not valid XML.');
    }

    const root = xml.documentElement;
    const pieces: Piece[] = [];

    const collectPieces = (parent: Element): void => {
        for (const element of Array.from(parent.children)) {
            if (element.tagName === 'furnitureGroup') {
                collectPieces(element);
            } else if (
                ['pieceOfFurniture', 'doorOrWindow', 'light'].includes(
                    element.tagName,
                )
            ) {
                pieces.push(readPiece(element));
            }
        }
    };

    collectPieces(root);

    const wallHeight = number(root, 'wallHeight', 250);
    const camera = root.querySelector('observerCamera');

    return {
        wallHeight,
        walls: Array.from(root.querySelectorAll(':scope > wall')).map(
            (element) => ({
                xStart: number(element, 'xStart'),
                yStart: number(element, 'yStart'),
                xEnd: number(element, 'xEnd'),
                yEnd: number(element, 'yEnd'),
                thickness: number(element, 'thickness', 10),
                height: number(element, 'height', wallHeight),
                arcExtent: number(element, 'arcExtent'),
                leftSideColor: color(element.getAttribute('leftSideColor')),
                rightSideColor: color(element.getAttribute('rightSideColor')),
                joinsAtStart: element.hasAttribute('wallAtStart'),
                joinsAtEnd: element.hasAttribute('wallAtEnd'),
            }),
        ),
        rooms: Array.from(root.querySelectorAll(':scope > room')).map(
            (element) => ({
                points: Array.from(element.querySelectorAll('point')).map(
                    (point): [number, number] => [
                        number(point, 'x'),
                        number(point, 'y'),
                    ],
                ),
                floorColor: color(element.getAttribute('floorColor')),
                ceilingColor: color(element.getAttribute('ceilingColor')),
                isFloorVisible:
                    element.getAttribute('floorVisible') !== 'false',
                isCeilingVisible:
                    element.getAttribute('ceilingVisible') !== 'false',
            }),
        ),
        pieces,
        start: camera
            ? {
                  x: number(camera, 'x'),
                  y: number(camera, 'y'),
                  yaw: number(camera, 'yaw'),
              }
            : null,
        files,
    };
}

/**
 * The text of a piece's OBJ model and the folder it is in. A model path may also
 * name a folder, or a zip inside the zip, holding the OBJ.
 */
export function findModel(
    files: ZipFiles,
    path: string,
): { files: ZipFiles; objPath: string } | null {
    let objPath: string | undefined = Object.hasOwn(files, path)
        ? path
        : undefined;

    if (!objPath) {
        const folder = path.replace(/\/+$/, '') + '/';
        objPath = Object.keys(files).find(
            (name) =>
                name.startsWith(folder) && name.toLowerCase().endsWith('.obj'),
        );
    }

    if (!objPath) {
        return null;
    }

    const data = files[objPath];

    // A zipped model: "PK" is the zip signature.
    if (data[0] === 0x50 && data[1] === 0x4b) {
        const info = zipInfo.get(files);
        const known = info?.models.get(objPath);

        if (known !== undefined) {
            return known;
        }

        const inner = unzip(
            data,
            (info?.depth ?? 0) + 1,
            info?.unpacked ?? { bytes: 0, entries: 0 },
        );
        const innerObj = Object.keys(inner).find((name) =>
            name.toLowerCase().endsWith('.obj'),
        );
        const model = innerObj ? { files: inner, objPath: innerObj } : null;
        info?.models.set(objPath, model);

        return model;
    }

    return { files, objPath };
}

function readPiece(element: Element): Piece {
    const materialColors: Record<string, number> = {};

    for (const material of Array.from(element.querySelectorAll('material'))) {
        const name = material.getAttribute('name');
        const materialColor = color(material.getAttribute('color'));

        if (name && materialColor !== null) {
            materialColors[name] = materialColor;
        }
    }

    return {
        name: element.getAttribute('name') ?? '',
        model: element.getAttribute('model') ?? '',
        isDoorOrWindow: element.tagName === 'doorOrWindow',
        isLight: element.tagName === 'light',
        isVisible: element.getAttribute('visible') !== 'false',
        x: number(element, 'x'),
        y: number(element, 'y'),
        elevation: number(element, 'elevation'),
        angle: number(element, 'angle'),
        width: number(element, 'width', 1),
        depth: number(element, 'depth', 1),
        height: number(element, 'height', 1),
        isMirrored: element.getAttribute('modelMirrored') === 'true',
        color: color(element.getAttribute('color')),
        materialColors,
        opacity: 1,
    };
}

function number(element: Element, name: string, fallback = 0): number {
    const value = element.getAttribute(name);

    return value === null ? fallback : Number.parseFloat(value);
}

/** A colour as Sweet Home 3D writes it ("FF8899AA", alpha first) as 0xRRGGBB. */
function color(value: string | null): number | null {
    return value ? Number.parseInt(value, 16) & 0xffffff : null;
}
