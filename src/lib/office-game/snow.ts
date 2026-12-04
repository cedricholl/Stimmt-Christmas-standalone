import * as THREE from 'three';
import { canvas2d } from './canvas';
import { footprintOf } from './city';
import type { Home } from './sh3d';

/**
 * Snow falling round the building, never inside it: flakes only fill the
 * air between just outside the walls and some way off, from above the roof
 * down to the street. They fall and drift in the vertex shader, so moving
 * them is one number a frame. In metres, unlike the plan.
 */

const FLAKES = 20000;
/** How far (m) outside the walls the snow starts, and how far it reaches. */
const MARGIN = 1;
const REACH = 30;
/** Flakes start this high (m) above the office floor, again once down. */
const ABOVE = 8;
/** A flake's size (m) and how fast (m/s) the slowest and fastest fall. */
const FLAKE_SIZE = 0.09;
const SLOWEST = 0.6;
const FASTEST = 1.3;
/** How far (m) a flake sways from side to side as it falls. */
const SWAY = 0.35;

export type Snow = {
    object: THREE.Points;
    /** Lets the snow fall on by this many seconds. */
    fall: (seconds: number) => void;
};

/** Snow from above the roof down to the street, `streetDepth` (m) below. */
export function buildSnow(home: Home, streetDepth: number): Snow {
    const { left, right, top, bottom } = footprintOf(home);
    const height = ABOVE + streetDepth;

    const positions = new Float32Array(FLAKES * 3);
    const seeds = new Float32Array(FLAKES);

    for (let i = 0; i < FLAKES; i++) {
        let x: number;
        let z: number;

        // Anywhere round the building, but not on it.
        do {
            x = THREE.MathUtils.randFloat(left - REACH, right + REACH);
            z = THREE.MathUtils.randFloat(top - REACH, bottom + REACH);
        } while (
            x > left - MARGIN &&
            x < right + MARGIN &&
            z > top - MARGIN &&
            z < bottom + MARGIN
        );

        positions.set([x, Math.random() * height - streetDepth, z], i * 3);
        seeds[i] = Math.random();
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
    // The flakes stay in their column, so the box they start in holds them.
    geometry.computeBoundingSphere();

    const time = { value: 0 };
    const material = new THREE.PointsMaterial({
        size: FLAKE_SIZE,
        map: flakeTexture(),
        transparent: true,
        depthWrite: false,
    });
    material.onBeforeCompile = (shader) => {
        shader.uniforms.time = time;
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                `#include <common>
                attribute float seed;
                uniform float time;`,
            )
            .replace(
                '#include <begin_vertex>',
                `vec3 transformed = position;
                float speed = mix(${SLOWEST.toFixed(2)}, ${FASTEST.toFixed(2)}, seed);
                float sway = time * (0.5 + seed) + seed * 6.2832;
                transformed.y = mod(position.y + ${streetDepth.toFixed(2)} - time * speed, ${height.toFixed(2)}) - ${streetDepth.toFixed(2)};
                transformed.x += sin(sway) * ${SWAY.toFixed(2)};
                transformed.z += cos(sway * 0.7) * ${SWAY.toFixed(2)};`,
            );
    };

    const object = new THREE.Points(geometry, material);
    // Only seen: never in the way of a click or a dart, and testing every
    // flake for one would take milliseconds a frame.
    object.raycast = () => {};

    return {
        object,
        fall: (seconds) => {
            time.value += seconds;
        },
    };
}

/** A soft round flake: white, fading out towards its edge. */
function flakeTexture(): THREE.CanvasTexture {
    const size = 32;
    const { canvas, context } = canvas2d(size, size);
    const glow = context.createRadialGradient(
        size / 2,
        size / 2,
        0,
        size / 2,
        size / 2,
        size / 2,
    );
    glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
    glow.addColorStop(0.5, 'rgba(255, 255, 255, 0.8)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, size, size);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    return texture;
}
