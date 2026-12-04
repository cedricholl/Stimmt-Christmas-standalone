import * as THREE from 'three';
import { canvas2d } from './canvas';
import { footprintOf, seededRandom } from './city';
import type { Home } from './sh3d';

/**
 * The night sky: a full moon low in the north, where you see it from the
 * window wall, and clouds drifting slowly round the horizon. All of them
 * are flat pictures turned to face you, far off and untouched by the fog.
 * In metres, round the office.
 */

/** Where the moon hangs: how far off, how high, and how far round from north. */
const MOON_DISTANCE = 200;
const MOON_HEIGHT = THREE.MathUtils.degToRad(7);
const MOON_TURN = THREE.MathUtils.degToRad(12);
/** The way to the moon: where its light comes from too (see build-level.ts). */
export const MOON_DIRECTION = new THREE.Vector3(
    -Math.sin(MOON_TURN) * Math.cos(MOON_HEIGHT),
    Math.sin(MOON_HEIGHT),
    -Math.cos(MOON_TURN) * Math.cos(MOON_HEIGHT),
);
const MOON_SIZE = 14;
const MOON_GLOW_SIZE = 70;

const CLOUDS = 22;
/** How far off (m) the clouds float, and how high above the office floor. */
const CLOUD_NEAR = 160;
const CLOUD_FAR = 235;
const CLOUD_LOW = 20;
const CLOUD_HIGH = 75;
/** Radians a second the clouds drift round. */
const CLOUD_DRIFT = 0.004;

export type Sky = {
    object: THREE.Group;
    /** Lets the clouds drift on by this many seconds. */
    drift: (seconds: number) => void;
};

export function buildSky(home: Home): Sky {
    const { left, right, top, bottom } = footprintOf(home);
    const random = seededRandom(1224);
    const sky = new THREE.Group();
    sky.position.set((left + right) / 2, 0, (top + bottom) / 2);

    const moonAt = MOON_DIRECTION.clone().multiplyScalar(MOON_DISTANCE);
    const glow = sprite(glowTexture(), MOON_GLOW_SIZE, MOON_GLOW_SIZE, 0.45);
    glow.material.blending = THREE.AdditiveBlending;
    glow.material.color.setHex(0x9fb4ff);
    glow.position.copy(moonAt);
    const moon = sprite(moonTexture(random), MOON_SIZE, MOON_SIZE, 1);
    moon.position.copy(moonAt);

    const clouds = new THREE.Group();
    const cloud = cloudTexture(random);

    for (let i = 0; i < CLOUDS; i++) {
        const turn = random() * Math.PI * 2;
        const distance = THREE.MathUtils.lerp(CLOUD_NEAR, CLOUD_FAR, random());
        const width = 60 + random() * 60;
        const puff = sprite(
            cloud,
            width,
            width * (0.3 + random() * 0.15),
            0.55,
        );
        puff.position.set(
            Math.sin(turn) * distance,
            THREE.MathUtils.lerp(CLOUD_LOW, CLOUD_HIGH, random()),
            Math.cos(turn) * distance,
        );
        puff.material.rotation = (random() - 0.5) * 0.2;
        clouds.add(puff);
    }

    sky.add(glow, moon, clouds);

    return {
        object: sky,
        drift: (seconds) => {
            clouds.rotation.y += seconds * CLOUD_DRIFT;
        },
    };
}

function sprite(
    texture: THREE.Texture,
    width: number,
    height: number,
    opacity: number,
): THREE.Sprite {
    const picture = new THREE.Sprite(
        new THREE.SpriteMaterial({
            map: texture,
            transparent: true,
            opacity,
            depthWrite: false,
            fog: false,
        }),
    );
    picture.scale.set(width, height, 1);
    // Only seen: never in the way of a click or a dart. A sprite can't be
    // raycast without the camera on the raycaster, and throws without it.
    picture.raycast = () => {};

    return picture;
}

/** A pale full moon with the grey patches of its seas. */
function moonTexture(random: () => number): THREE.CanvasTexture {
    const size = 128;
    const { canvas, context } = canvas2d(size, size);
    const middle = size / 2;

    context.beginPath();
    context.arc(middle, middle, middle - 2, 0, Math.PI * 2);
    context.fillStyle = '#f4f1e4';
    context.fill();
    context.clip();

    for (let i = 0; i < 9; i++) {
        context.beginPath();
        context.arc(
            middle + (random() - 0.5) * size * 0.7,
            middle + (random() - 0.5) * size * 0.7,
            6 + random() * 16,
            0,
            Math.PI * 2,
        );
        context.fillStyle = `rgba(150, 150, 140, ${0.2 + random() * 0.25})`;
        context.fill();
    }

    return colored(canvas);
}

/** A soft, lumpy cloud: many round puffs, thinning towards the edges. */
function cloudTexture(random: () => number): THREE.CanvasTexture {
    const width = 256;
    const height = 128;
    const { canvas, context } = canvas2d(width, height);

    for (let i = 0; i < 40; i++) {
        const x = width * (0.15 + random() * 0.7);
        const y = height * (0.35 + random() * 0.35);
        const radius = 18 + random() * 30;
        const puff = context.createRadialGradient(x, y, 0, x, y, radius);
        puff.addColorStop(0, 'rgba(120, 130, 158, 0.5)');
        puff.addColorStop(1, 'rgba(120, 130, 158, 0)');
        context.fillStyle = puff;
        context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    return colored(canvas);
}

/** A soft round glow, bright in the middle and gone at the edge. */
function glowTexture(): THREE.CanvasTexture {
    const size = 64;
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
    glow.addColorStop(0.25, 'rgba(255, 255, 255, 0.35)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, size, size);

    return colored(canvas);
}

function colored(canvas: HTMLCanvasElement): THREE.CanvasTexture {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    return texture;
}
