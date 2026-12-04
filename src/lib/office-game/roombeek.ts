/**
 * Roombeek in Enschede round the office, roughly as it is: taken by eye from
 * Google Maps' 3D view, so near enough, not surveyed. In metres on the plan's
 * axes: x to the east, z to the south, with the office at x -4 to 37 and
 * z -5 to 6, its window wall facing north over a car park and a field,
 * Moutlaan along its west wall, and the glass stairwell and the neighbour
 * joined onto its east end. Near the office it follows a top-down view. The south, where the office has
 * no windows, is left empty.
 */

/** An axis-aligned rectangle on the ground, in metres. */
export type Rect = {
    left: number;
    right: number;
    top: number;
    bottom: number;
};

/**
 * A building: `modern` is a flat-roofed block of offices or flats, `office`
 * the same in white with blue glass, `glass` a glass stairwell, `brick` in red
 * brick, `houses` a row of Dutch terraced houses under a pitched roof.
 */
export type Block = Rect & {
    kind: 'modern' | 'office' | 'glass' | 'brick' | 'houses';
    floors: number;
};

/**
 * A street along a line of points: `asphalt` for the through roads,
 * `klinkers` for the brick-paved streets, `bikePath` for the red cycle paths.
 */
export type Street = {
    kind: 'asphalt' | 'klinkers' | 'bikePath';
    width: number;
    points: Array<[number, number]>;
    hasLamps: boolean;
};

/** A car park, its aisles running along x or along z. */
export type CarPark = Rect & { aislesAlong: 'x' | 'z' };

/** A row of trees from one point to another, one every `every` metres. */
export type TreeRow = {
    from: [number, number];
    to: [number, number];
    every: number;
};

/** A patch of trees standing anywhere in it. */
export type Wood = Rect & { trees: number };

export type Hedge = { from: [number, number]; to: [number, number] };

export const BLOCKS: Block[] = [
    // Right by the office (from the top-down views). Straight out of the bar
    // windows the low entrance building with the curved roof; on their
    // right, a small gap from our east wall, the glass stairwell up to the
    // office; round it the white neighbour joined onto our building:
    // Muziekpartners, then the part with the solar panels.
    { kind: 'modern', left: 38, right: 58, top: -4.6, bottom: 2.7, floors: 1 },
    {
        kind: 'glass',
        left: 38.8,
        right: 53.5,
        top: 3.4,
        bottom: 10.1,
        floors: 4,
    },
    { kind: 'office', left: 37.2, right: 59, top: 10.1, bottom: 19, floors: 4 },
    {
        kind: 'office',
        left: 53.5,
        right: 59,
        top: 3.4,
        bottom: 10.1,
        floors: 4,
    },
    { kind: 'office', left: 59, right: 82, top: 4, bottom: 23, floors: 4 },

    // North, across the car park and the field: TriMM in red brick, the white
    // and blue block, small blocks past Moutlaan and the flats by Primera on
    // Brouwerijstraat, the tallest round here.
    { kind: 'brick', left: -14, right: 12, top: -60, bottom: -28, floors: 4 },
    { kind: 'office', left: 84, right: 106, top: -50, bottom: -28, floors: 5 },
    { kind: 'modern', left: -7, right: 6, top: -90, bottom: -75, floors: 3 },
    { kind: 'modern', left: 12, right: 24, top: -95, bottom: -77, floors: 3 },
    { kind: 'modern', left: 91, right: 106, top: -98, bottom: -86, floors: 3 },
    { kind: 'modern', left: 115, right: 149, top: -96, bottom: -76, floors: 9 },

    // Nieuwluststraat: terraced houses both sides, and the Jumbo; Kievitstraat
    // behind.
    {
        kind: 'houses',
        left: -110,
        right: -88,
        top: -110,
        bottom: -101,
        floors: 2,
    },
    {
        kind: 'houses',
        left: -74,
        right: -52,
        top: -110,
        bottom: -101,
        floors: 2,
    },
    {
        kind: 'houses',
        left: -48,
        right: -26,
        top: -110,
        bottom: -101,
        floors: 2,
    },
    { kind: 'houses', left: -22, right: 0, top: -110, bottom: -101, floors: 2 },
    { kind: 'houses', left: 4, right: 22, top: -110, bottom: -101, floors: 2 },
    { kind: 'houses', left: 34, right: 58, top: -110, bottom: -101, floors: 2 },
    {
        kind: 'houses',
        left: -110,
        right: -88,
        top: -133,
        bottom: -124,
        floors: 2,
    },
    {
        kind: 'houses',
        left: -74,
        right: -54,
        top: -133,
        bottom: -124,
        floors: 2,
    },
    {
        kind: 'houses',
        left: -50,
        right: -28,
        top: -133,
        bottom: -124,
        floors: 2,
    },
    {
        kind: 'houses',
        left: -24,
        right: -2,
        top: -133,
        bottom: -124,
        floors: 2,
    },
    { kind: 'houses', left: 2, right: 22, top: -133, bottom: -124, floors: 2 },
    { kind: 'houses', left: 36, right: 60, top: -133, bottom: -124, floors: 2 },
    {
        kind: 'houses',
        left: 81,
        right: 105,
        top: -133,
        bottom: -124,
        floors: 2,
    },
    {
        kind: 'modern',
        left: 115,
        right: 137,
        top: -135,
        bottom: -121,
        floors: 2,
    },
    {
        kind: 'houses',
        left: -60,
        right: -30,
        top: -158,
        bottom: -149,
        floors: 2,
    },
    {
        kind: 'houses',
        left: -20,
        right: 10,
        top: -158,
        bottom: -149,
        floors: 2,
    },

    // East, across Brouwerijstraat: the HEMA block, the low building with the
    // green roof, flats towards Roomweg.
    { kind: 'modern', left: 116, right: 147, top: -38, bottom: 4, floors: 4 },
    { kind: 'modern', left: 151, right: 190, top: -18, bottom: 10, floors: 2 },
    { kind: 'modern', left: 165, right: 181, top: -45, bottom: -22, floors: 4 },
    { kind: 'modern', left: 223, right: 237, top: -30, bottom: 0, floors: 4 },

    // Het Roombeekhofje: red brick round a courtyard, past Roomweg.
    { kind: 'brick', left: 223, right: 281, top: -104, bottom: -94, floors: 4 },
    { kind: 'brick', left: 223, right: 281, top: -68, bottom: -58, floors: 4 },
    { kind: 'brick', left: 223, right: 233, top: -94, bottom: -68, floors: 4 },
    { kind: 'brick', left: 271, right: 281, top: -94, bottom: -68, floors: 4 },

    // West: the grey block across Moutlaan, brick flats on Doctor van Damstraat
    // and the tall flat by Hulsmaatstraat.
    { kind: 'modern', left: -46, right: -14, top: -2, bottom: 18, floors: 3 },
    { kind: 'brick', left: -76, right: -64, top: -34, bottom: -8, floors: 3 },
    { kind: 'modern', left: -115, right: -89, top: -12, bottom: 6, floors: 8 },
];

export const STREETS: Street[] = [
    // The service road along our window wall, and the road past the car park.
    {
        kind: 'klinkers',
        width: 6,
        points: [
            [-9, -10],
            [110, -10],
        ],
        hasLamps: true,
    },
    {
        kind: 'klinkers',
        width: 5,
        points: [
            [-9, -25],
            [110, -25],
        ],
        hasLamps: true,
    },
    // Moutlaan: across the north, past the field, and down along our west wall.
    {
        kind: 'klinkers',
        width: 9,
        points: [
            [-82, -40],
            [-20, -66],
            [52, -70],
            [80, -73],
            [110, -78],
        ],
        hasLamps: true,
    },
    {
        kind: 'klinkers',
        width: 6,
        points: [
            [-9, 30],
            [-9, -25],
        ],
        hasLamps: true,
    },
    {
        kind: 'klinkers',
        width: 6,
        points: [
            [28, -70],
            [28, -117],
        ],
        hasLamps: true,
    },
    {
        kind: 'asphalt',
        width: 6,
        points: [
            [-110, -117],
            [110, -117],
        ],
        hasLamps: true,
    },
    {
        kind: 'asphalt',
        width: 7,
        points: [
            [110, 40],
            [110, -142],
        ],
        hasLamps: true,
    },
    {
        kind: 'asphalt',
        width: 7,
        points: [
            [-82, 40],
            [-82, -132],
        ],
        hasLamps: true,
    },
    // Roomweg, with a cycle path either side.
    {
        kind: 'asphalt',
        width: 12,
        points: [
            [161, -164],
            [193, -82],
            [208, 6],
            [217, 40],
        ],
        hasLamps: true,
    },
    {
        kind: 'bikePath',
        width: 2.5,
        points: [
            [153.6, -161.1],
            [185.4, -79.6],
            [200.3, 7.9],
            [209.3, 42],
        ],
        hasLamps: false,
    },
    {
        kind: 'bikePath',
        width: 2.5,
        points: [
            [168.4, -166.9],
            [200.6, -84.4],
            [215.7, 4.1],
            [224.7, 38],
        ],
        hasLamps: false,
    },
];

/** Paved squares: Brouwerijplein, with its round planter. */
export const SQUARES: Rect[] = [
    { left: 151, right: 178, top: -97, bottom: -70 },
];

export const CAR_PARKS: CarPark[] = [
    // Along our window wall, between the service road and the road past it.
    { left: -6, right: 82, top: -22, bottom: -13, aislesAlong: 'x' },
    // In front of the HEMA block.
    { left: 117, right: 148, top: 6, bottom: 20, aislesAlong: 'x' },
];

/** Empty lots, snowed over. */
export const FIELDS: Rect[] = [
    // The big field across the car park, with a path through it.
    { left: 14, right: 50, top: -58, bottom: -28 },
    { left: 54, right: 80, top: -58, bottom: -28 },
    { left: 35, right: 67, top: -99, bottom: -77 },
    { left: -62, right: -12, top: -92, bottom: -72 },
];

export const TREE_ROWS: TreeRow[] = [
    // Along Moutlaan.
    { from: [-72, -51], to: [-22.3, -71.5], every: 9 },
    { from: [-20, -72], to: [22, -74.3], every: 9 },
    { from: [34, -75], to: [52, -76], every: 9 },
    // In front of the HEMA block.
    { from: [119, 22.5], to: [147, 22.5], every: 5 },
    // Along Nieuwluststraat.
    { from: [-100, -113], to: [-88, -113], every: 12 },
    { from: [-76, -113], to: [22, -113], every: 14 },
    { from: [34, -113], to: [60, -113], every: 13 },
    // Along Roomweg, both sides.
    { from: [151.4, -160], to: [183, -78], every: 10 },
    { from: [182.3, -80], to: [197.3, 8], every: 10 },
    { from: [171, -168], to: [203, -86], every: 10 },
    { from: [204, -84], to: [219, 4], every: 10 },
];

/**
 * Single trees, with their size: the big one in the planter on
 * Brouwerijplein and a few young ones on the empty lots.
 */
export const TREES: Array<[number, number, number]> = [
    [161, -73, 1.7],
    [24, -40, 0.7],
    [44, -50, 0.7],
    [62, -35, 0.6],
    [42, -88, 0.7],
];

export const WOODS: Wood[] = [
    // The trees along Fazantstraat, south-west of us.
    { left: -77, right: -48, top: 0, bottom: 30, trees: 25 },
    { left: -46, right: -14, top: 19, bottom: 30, trees: 12 },
    // Round the tall flat in the west.
    { left: -140, right: -87, top: -45, bottom: -15, trees: 30 },
];

export const HEDGES: Hedge[] = [{ from: [117, 20.8], to: [148, 20.8] }];

/** Bollards where the brick streets meet. */
export const BOLLARDS: Array<[number, number]> = [
    [26, -66],
    [28, -66],
    [30, -66],
    [-12.5, -6.5],
    [-12.5, -13.5],
];
