import * as THREE from 'three';

/**
 * Hard shadows, for the frame rate. three.js blurs a shadow's edge with five
 * samples of the shadow map round a circle, turned a different way at every
 * pixel; this takes one, right where the pixel is, for spot lights, the moon
 * and the point lights alike. The GPU still blends the four shadow-map texels
 * round it, so the edge is crisp but not jagged, and without grain. Shadows
 * were half of the whole frame: at 1080p on an M1 Pro, sixteen samples cost
 * 1.6 ms a frame more than five, and one costs less again.
 *
 * (Skipping the shadow where a surface faces away from its light, which adds
 * nothing there anyway, was tried too: the picture stayed the same, but the
 * extra test made the GPU slower, not faster.)
 */

/** Marks the shader chunk as changed, so it's changed only once. */
const PATCHED = '// office-game: shadows patched';

/** The five samples for a spot light's or the moon's shadow. */
const FLAT_SAMPLES =
    /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \) \* radius, shadowCoord\.z \) \)[\s\S]*?\) \* 0\.2;/;
/** The five samples for a point light's, round a cube. */
const CUBE_SAMPLES =
    /vec2 sample0 = vogelDiskSample\( 0, 5, phi \);[\s\S]*?\) \* 0\.2;/;

export function hardShadows(): void {
    const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;

    if (chunk.includes(PATCHED)) {
        return;
    }

    if (!FLAT_SAMPLES.test(chunk) || !CUBE_SAMPLES.test(chunk)) {
        console.warn(
            'The shadow shader has changed: shadows keep three.js’s own five soft samples.',
        );

        return;
    }

    THREE.ShaderChunk.shadowmap_pars_fragment = `${PATCHED}
${chunk
    .replace(
        FLAT_SAMPLES,
        'shadow = texture( shadowMap, vec3( shadowCoord.xy, shadowCoord.z ) );',
    )
    .replace(
        CUBE_SAMPLES,
        'shadow = texture( shadowMap, vec4( bd3D, dp ) );',
    )}`;
}
