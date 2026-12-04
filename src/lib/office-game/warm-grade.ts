import type { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * The look of a 2000s Christmas film: worked into the last step, after the
 * tone mapping, so it costs no extra pass. Blacks lift to a warm brown
 * instead of grey, highlights turn a golden cream instead of white, reds and
 * greens get a little fuller and a soft S-curve gives the picture depth.
 */

/** How much fuller the colours get: 1 leaves them as they are. */
const SATURATION = 1.08;
/** Highlights are multiplied by this: less blue makes white a warm cream. */
const GAIN = [1.03, 0.99, 0.9];
/** Blacks are lifted to this: a deep warm brown. */
const LIFT = [0.04, 0.018, 0.0];
/** How much of a soft S-curve: 0 leaves the contrast as it is. */
const CONTRAST = 0.12;

const vec3 = ([r, g, b]: number[]): string =>
    `vec3(${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)})`;

/** Adds the warm grade to the output pass, after its colour conversion. */
export function warmGrade(output: OutputPass): void {
    const material = output.material;
    const colorSpace = /#ifdef SRGB_TRANSFER[\s\S]*?#endif/;

    // A three.js update could change the shader; then it's left as it was.
    if (!colorSpace.test(material.fragmentShader)) {
        return;
    }

    material.fragmentShader = material.fragmentShader.replace(
        colorSpace,
        (conversion) => `${conversion}

            vec3 graded = gl_FragColor.rgb;
            float luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
            graded = mix(vec3(luma), graded, ${SATURATION.toFixed(3)});
            graded = clamp(
                graded * ${vec3(GAIN)} + ${vec3(LIFT)} * (1.0 - graded),
                0.0,
                1.0
            );
            graded = mix(
                graded,
                graded * graded * (3.0 - 2.0 * graded),
                ${CONTRAST.toFixed(3)}
            );
            gl_FragColor.rgb = graded;`,
    );
    material.needsUpdate = true;
}
