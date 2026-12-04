/** A blank canvas this big (px) to paint a texture on, with its 2D context. */
export function canvas2d(
    width: number,
    height: number,
): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    return { canvas, context: canvas.getContext('2d')! };
}
