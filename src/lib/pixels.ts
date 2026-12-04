/**
 * The game's pixel art, on a 12 × 12 grid as SVG path data: drawn as SVG in
 * the screens, and onto the canvas in a clip of your run (`Path2D` reads the
 * same paths), so both look the same.
 */
export type Pixels = Array<{ fill: string; d: string; opacity?: number }>;

/** An elf hat: green felt, a red band and a gold bell on its tip. */
export const HAT_PIXELS: Pixels = [
    { fill: '#d4a531', d: 'M9 1h2v2H9z' },
    {
        fill: '#1d6b3a',
        d: 'M7 3h2v1H7zM6 4h3v1H6zM5 5h4v1H5zM4 6h5v1H4zM3 7h6v1H3z',
    },
    { fill: '#2f8a4f', d: 'M8 3h1v1H8zM8 4h1v2H8z' },
    { fill: '#c0182a', d: 'M2 8h8v2H2z' },
    { fill: '#05120c', d: 'M2 10h8v1H2z', opacity: 0.35 },
];

/** The old rotary phone: red bakelite, the handset on its cradle, a cream dial. */
export const PHONE_PIXELS: Pixels = [
    // The handset, with its ear and mouth pieces.
    { fill: '#9e1b22', d: 'M2 2h8v1H2zM1 3h3v1H1zM8 3h3v1H8z' },
    { fill: '#c43a40', d: 'M3 2h6v1H3z', opacity: 0.6 },
    // The cradle's prongs, the body and its shadow underneath.
    { fill: '#6e1218', d: 'M3 4h1v1H3zM8 4h1v1H8z' },
    { fill: '#9e1b22', d: 'M3 5h6v1H3zM2 6h8v1H2zM1 7h10v3H1z' },
    { fill: '#6e1218', d: 'M1 10h10v1H1z' },
    // The dial.
    { fill: '#efe6cf', d: 'M5 6h2v1H5zM4 7h4v2H4zM5 9h2v1H5z' },
    { fill: '#231a17', d: 'M5 7h2v2H5z' },
];
