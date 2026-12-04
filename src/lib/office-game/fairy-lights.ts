import * as THREE from 'three';
import { canvas2d } from './canvas';
import { seededRandom } from './city';
import { planBounds } from './ceiling';
import type { LightStrip } from './ceiling';
import type { Home, Piece } from './sh3d';

/**
 * Christmas lights: strings of small bulbs hung along every wall just under
 * the ceiling, sagging between hooks, some warm white and some in colour,
 * twinkling softly. The bulbs of the lamps glow too, and so do the
 * decorations' lights. None of them is
 * a real light, which would cost on every pixel: each bulb is a glowing dot,
 * all of them one draw call, and they twinkle in the vertex shader.
 *
 * The floor is glossy and the windows are dark mirrors at night: each bulb,
 * lamp and ceiling light strip shines back off them, drawn where its mirror
 * image behind them is seen through them, so what stands in front still
 * hides it. Off the floor a light is a soft streak, in glass a soft dot. In
 * plan centimetres (plan y is the scene's z), scaled to metres as a whole.
 */

const CM = 0.01;

/** How far (cm) below a wall's top the hooks are, and between two hooks. */
const HOOK_DROP = 45;
const HOOK_SPACING = 110;
/** How far (cm) a string sags between two hooks. */
const SAG = 14;
/** Between two bulbs on a string, and out from the wall's face (cm). */
const BULB_SPACING = 12;
const OFF_THE_WALL = 4;
/** Kept free (cm) at each end of a wall, where it meets the next one. */
const CORNER = 20;
/** Walls shorter than this (cm) get no string. */
const SHORTEST = 80;
/**
 * A bulb's glow (cm across), and a lamp bulb's: this many times the bulb,
 * up to the largest.
 */
const BULB_SIZE = 16;
const LAMP_GLOW_PER_SIZE = 5;
const LAMP_GLOW_SIZE = 70;
/** A bulb's seed from here up flickers like a flame instead of twinkling. */
const FLICKERS = 2;
/** Share of the strings that are warm white; the rest are coloured. */
const WARM_WHITE_STRINGS = 0.5;
const WARM_WHITE = '#ffc978';
const COLOURS = ['#ff3b30', '#2bd46b', '#ffb000', '#3d8bff', '#ff5fa2'];
const LAMP_BULB = '#ffd9a0';
const WIRE_COLOR = 0x1e2b1f;
/**
 * A light strip shines back as a row of glows this far (cm) apart, close
 * enough to run together, each dim, as they add up.
 */
const STRIP_SPACING = 5;
const STRIP_GLOW_SIZE = 40;
const STRIP_COLOR = '#5e564c';
/**
 * How much of a light the floor gives back: little looking straight down,
 * more looking along it, as with any polished floor.
 */
const FLOOR_STRAIGHT_ON = 0.15;
const FLOOR_ALONG = 0.75;
/** A reflection off the floor is this much bigger, smeared towards you. */
const FLOOR_STRETCH = 2.5;
/** The office floor's height (m). */
const FLOOR = 0;
/**
 * And off glass: a dark window at night is nearly a mirror. Its reflection is
 * a little bigger than the light, for the soft halo glass gives a light.
 */
const GLASS_STRAIGHT_ON = 0.6;
const GLASS_ALONG = 0.9;
const GLASS_STRETCH = 1.6;
/** How far (m) in front of what it lies on a shine shows. */
const SHINE_LIFT = 0.01;
/** As good as endless: the floor has no edge for a shine to fall off. */
const ENDLESS = 1e5;

/**
 * A flat rectangle lights shine back off, in metres: its middle, the way its
 * face looks, its two sides' directions and half their lengths.
 */
type Mirror = {
    middle: THREE.Vector3;
    facing: THREE.Vector3;
    across: THREE.Vector3;
    up: THREE.Vector3;
    halfWidth: number;
    halfHeight: number;
    /** Share of a light given back looking straight at it, and along it. */
    straightOn: number;
    along: number;
    /** How much bigger than the light its reflection is. */
    stretch: number;
};

export type FairyLights = {
    object: THREE.Group;
    /** Lets the bulbs twinkle on by this many seconds. */
    twinkle: (seconds: number) => void;
};

/** A lamp's bulb: its middle, and how big it is across (m). */
export type Bulb = {
    at: THREE.Vector3;
    across: number;
};

/**
 * A decoration's own light, a bulb on the tree, its star or a candle's flame:
 * its middle (m), colour, glow (cm across), and whether it burns steadily,
 * twinkles slowly or flickers like a flame.
 */
export type Twinkle = {
    at: THREE.Vector3;
    color: string;
    size: number;
    isSteady: boolean;
    isFlickering?: boolean;
};

export function buildFairyLights(
    home: Home,
    lampBulbs: Bulb[],
    lightStrips: LightStrip[],
    windowPanes: Piece[],
    twinkles: Twinkle[],
): FairyLights {
    const random = seededRandom(2512);
    const [minX, maxX, minY, maxY] = planBounds(home.walls);
    const positions: number[] = [];
    const colors: number[] = [];
    const sizes: number[] = [];
    const seeds: number[] = [];
    const glows: number[] = [];
    const wire: number[] = [];
    const color = new THREE.Color();

    const addBulb = (
        x: number,
        height: number,
        y: number,
        hex: string,
        size: number,
        seed: number,
        isOnlyShine = false,
    ): void => {
        color.set(hex);
        positions.push(x, height, y);
        colors.push(color.r, color.g, color.b);
        sizes.push(size * CM);
        seeds.push(seed);
        glows.push(isOnlyShine ? 0 : 1);
    };

    const isIndoors = (x: number, y: number): boolean =>
        x > minX && x < maxX && y > minY && y < maxY;

    for (const wall of home.walls) {
        const length = Math.hypot(
            wall.xEnd - wall.xStart,
            wall.yEnd - wall.yStart,
        );

        // A curved wall would need its string bent round it.
        if (length < SHORTEST || Math.abs(wall.arcExtent) > 1e-3) {
            continue;
        }

        const ux = (wall.xEnd - wall.xStart) / length;
        const uy = (wall.yEnd - wall.yStart) / length;
        const hookHeight = wall.height - HOOK_DROP;

        // A string on each face, unless that face looks out of the building.
        for (const side of [1, -1]) {
            const out = (wall.thickness / 2 + OFF_THE_WALL) * side;
            const nx = uy * out;
            const ny = -ux * out;

            if (
                !isIndoors(
                    wall.xStart + ux * (length / 2) + nx * 2,
                    wall.yStart + uy * (length / 2) + ny * 2,
                )
            ) {
                continue;
            }

            const isWarmWhite = random() < WARM_WHITE_STRINGS;
            const firstColour = Math.floor(random() * COLOURS.length);
            const span = length - CORNER * 2;
            const hooks = Math.max(1, Math.round(span / HOOK_SPACING));
            const bulbs = Math.max(2, Math.round(span / BULB_SPACING));
            const pointAt = (at: number): [number, number, number] => {
                const between = ((at * hooks) / span) % 1;
                const along = CORNER + at;

                return [
                    wall.xStart + ux * along + nx,
                    hookHeight - SAG * 4 * between * (1 - between),
                    wall.yStart + uy * along + ny,
                ];
            };

            for (let i = 0; i <= bulbs; i++) {
                const [x, height, y] = pointAt((span * i) / bulbs);
                // Each bulb hangs a little below the wire.
                addBulb(
                    x,
                    height - 2,
                    y,
                    isWarmWhite
                        ? WARM_WHITE
                        : COLOURS[(firstColour + i) % COLOURS.length],
                    BULB_SIZE,
                    random(),
                );

                if (i > 0) {
                    wire.push(
                        ...pointAt((span * (i - 1)) / bulbs),
                        x,
                        height,
                        y,
                    );
                }
            }
        }
    }

    // The lamps are on: a warm glow round each of their bulbs.
    for (const bulb of lampBulbs) {
        addBulb(
            bulb.at.x / CM,
            bulb.at.y / CM,
            bulb.at.z / CM,
            LAMP_BULB,
            THREE.MathUtils.clamp(
                (bulb.across / CM) * LAMP_GLOW_PER_SIZE,
                BULB_SIZE,
                LAMP_GLOW_SIZE,
            ),
            -1,
        );
    }

    for (const twinkle of twinkles) {
        addBulb(
            twinkle.at.x / CM,
            twinkle.at.y / CM,
            twinkle.at.z / CM,
            twinkle.color,
            twinkle.size,
            twinkle.isSteady
                ? -1
                : twinkle.isFlickering
                  ? FLICKERS + random()
                  : random(),
        );
    }

    // The ceiling's strips glow by themselves; only their shine is added.
    for (const strip of lightStrips) {
        const count = Math.max(1, Math.round(strip.length / STRIP_SPACING));

        for (let i = 0; i <= count; i++) {
            addBulb(
                strip.x - strip.length / 2 + (strip.length * i) / count,
                strip.height,
                strip.y,
                STRIP_COLOR,
                STRIP_GLOW_SIZE,
                -1,
                true,
            );
        }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    // In metres: the glow's size is worked out after the group's scaling.
    geometry.setAttribute(
        'bulbSize',
        new THREE.Float32BufferAttribute(sizes, 1),
    );
    geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
    geometry.setAttribute('glows', new THREE.Float32BufferAttribute(glows, 1));

    const time = { value: 0 };
    const glow = glowTexture(false);
    const streak = glowTexture(true);
    const largestGlow = sizes.reduce((largest, size) =>
        Math.max(largest, size),
    );
    const floorShine = new THREE.Points(
        geometry,
        glowMaterial(time, streak, floorMirror()),
    );
    // On the floor under every light, and so round wherever you stand: never
    // out of view, and never left out.
    floorShine.frustumCulled = false;
    // Each pane's only in view now and then: its shine is left out the rest
    // of the time, bounded by the pane.
    const paneShines = windowPanes
        .map(glassMirror)
        .map(
            (mirror) =>
                new THREE.Points(
                    shownOn(geometry, mirror, largestGlow),
                    glowMaterial(time, glow, mirror),
                ),
        );
    const shines = [floorShine, ...paneShines];

    const lights = new THREE.Group();
    lights.add(
        new THREE.Points(geometry, glowMaterial(time, glow)),
        ...shines,
        new THREE.LineSegments(
            new THREE.BufferGeometry().setAttribute(
                'position',
                new THREE.Float32BufferAttribute(wire, 3),
            ),
            new THREE.LineBasicMaterial({ color: WIRE_COLOR }),
        ),
    );
    lights.scale.setScalar(CM);
    // Only seen: never in the way of a click or a dart, and testing every
    // bulb of every shine for one would take milliseconds a frame.
    lights.children.forEach((child) => {
        child.raycast = () => {};
    });

    return {
        object: lights,
        twinkle: (seconds) => {
            time.value += seconds;
        },
    };
}

/**
 * The bulbs again, for their shine in one mirror: the same buffers, but
 * bounded by the mirror rather than by the bulbs, since that's the only place
 * the shine shows. A view that doesn't take in the mirror then leaves the
 * shine out, without drawing a bulb. Bounded a little past the mirror's
 * edges: a glow near one spills over by up to half the largest glow (m
 * across), as much bigger as the mirror makes it, for a view up to 90° wide.
 * Seen in a real mirror too, which draws its points to the size of its own
 * picture (see office-game.ts), so they spill over no further there. In plan
 * centimetres, as the bulbs are.
 */
function shownOn(
    bulbs: THREE.BufferGeometry,
    mirror: Mirror,
    largestGlow: number,
): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();

    for (const [name, attribute] of Object.entries(bulbs.attributes)) {
        geometry.setAttribute(name, attribute);
    }

    const spill = (largestGlow * mirror.stretch) / 2 + SHINE_LIFT;
    geometry.boundingSphere = new THREE.Sphere(
        mirror.middle.clone().divideScalar(CM),
        (Math.hypot(mirror.halfWidth, mirror.halfHeight) + spill) / CM,
    );
    geometry.boundingBox = geometry.boundingSphere.getBoundingBox(
        new THREE.Box3(),
    );

    return geometry;
}

/**
 * The office floor, shining back the lights above it: a polished floor
 * smears each into a streak towards you (see `glowTexture`).
 */
function floorMirror(): Mirror {
    return {
        middle: new THREE.Vector3(0, FLOOR, 0),
        facing: new THREE.Vector3(0, 1, 0),
        across: new THREE.Vector3(1, 0, 0),
        up: new THREE.Vector3(0, 0, 1),
        halfWidth: ENDLESS,
        halfHeight: ENDLESS,
        straightOn: FLOOR_STRAIGHT_ON,
        along: FLOOR_ALONG,
        stretch: FLOOR_STRETCH,
    };
}

/**
 * A window's glass: upright across the piece, in its middle. A piece faces
 * (-sin, cos) on the plan and runs along (cos, sin).
 */
function glassMirror(pane: Piece): Mirror {
    const across = new THREE.Vector3(
        Math.cos(pane.angle),
        0,
        Math.sin(pane.angle),
    );

    return {
        middle: new THREE.Vector3(
            pane.x * CM,
            (pane.elevation + pane.height / 2) * CM,
            pane.y * CM,
        ),
        facing: new THREE.Vector3(-across.z, 0, across.x),
        across,
        up: new THREE.Vector3(0, 1, 0),
        halfWidth: (pane.width / 2) * CM,
        halfHeight: (pane.height / 2) * CM,
        straightOn: GLASS_STRAIGHT_ON,
        along: GLASS_ALONG,
        stretch: GLASS_STRETCH,
    };
}

/**
 * Glowing dots, each its own size, with a slow, gentle twinkle of its own; a
 * lamp or strip (seed below 0) burns steadily, and a flame (seed from
 * FLICKERS up) flickers. Given a mirror, each is drawn
 * on it where you'd see its mirror image, as big as that image looks, and
 * only where that falls on the mirror and both you and the light are in
 * front of it.
 */
function glowMaterial(
    time: { value: number },
    map: THREE.Texture,
    mirror?: Mirror,
): THREE.PointsMaterial {
    const material = new THREE.PointsMaterial({
        size: 1,
        map,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        // Lights shine through the night; they don't fade into it.
        fog: false,
        toneMapped: false,
    });
    const hidden = 'gl_Position = vec4(2.0, 2.0, 2.0, 1.0);';

    const placed = mirror
        ? `vec4 lightAt = modelMatrix * vec4(transformed, 1.0);
        float eyeOff = dot(cameraPosition - mirrorMiddle, mirrorFacing);
        float lightOff = dot(lightAt.xyz - mirrorMiddle, mirrorFacing);
        vec3 mirrored = lightAt.xyz - 2.0 * lightOff * mirrorFacing;
        vec3 onMirror = mix(
            cameraPosition,
            mirrored,
            eyeOff / (abs(eyeOff + lightOff) < 1e-4 ? 1e-4 : eyeOff + lightOff)
        );
        vec3 fromMiddle = onMirror - mirrorMiddle;
        onMirror += mirrorFacing * sign(eyeOff) * ${SHINE_LIFT.toFixed(3)};
        vec4 mvPosition = viewMatrix * vec4(onMirror, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float mirroredDepth = max(-(viewMatrix * vec4(mirrored, 1.0)).z, 1e-4);
        float straightOn =
            abs(eyeOff) / max(distance(cameraPosition, onMirror), 1e-4);
        vColor *= mix(mirrorShine.y, mirrorShine.x, straightOn);

        if (
            eyeOff * lightOff <= 0.0 ||
            abs(dot(fromMiddle, mirrorAcross)) > mirrorHalfSize.x ||
            abs(dot(fromMiddle, mirrorUp)) > mirrorHalfSize.y
        ) {
            ${hidden}
        }`
        : `#include <project_vertex>

        if (glows < 0.5) {
            ${hidden}
        }`;
    // The attenuation after this divides by the shine's own depth: undone,
    // so it's as big as the mirror image further off.
    const pointSize = mirror
        ? `gl_PointSize = size * bulbSize * mirrorStretch
            * -mvPosition.z / mirroredDepth;`
        : 'gl_PointSize = size * bulbSize;';

    material.onBeforeCompile = (shader) => {
        shader.uniforms.time = time;

        if (mirror) {
            Object.assign(shader.uniforms, {
                mirrorMiddle: { value: mirror.middle },
                mirrorFacing: { value: mirror.facing },
                mirrorAcross: { value: mirror.across },
                mirrorUp: { value: mirror.up },
                mirrorHalfSize: {
                    value: new THREE.Vector2(
                        mirror.halfWidth,
                        mirror.halfHeight,
                    ),
                },
                mirrorShine: {
                    value: new THREE.Vector2(mirror.straightOn, mirror.along),
                },
                mirrorStretch: { value: mirror.stretch },
            });
        }

        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                `#include <common>
                attribute float bulbSize;
                attribute float seed;
                attribute float glows;
                uniform float time;
                uniform vec3 mirrorMiddle;
                uniform vec3 mirrorFacing;
                uniform vec3 mirrorAcross;
                uniform vec3 mirrorUp;
                uniform vec2 mirrorHalfSize;
                uniform vec2 mirrorShine;
                uniform float mirrorStretch;`,
            )
            .replace(
                '#include <color_vertex>',
                `#include <color_vertex>
                float twinkle = seed < 0.0
                    ? 1.0
                    : seed < ${FLICKERS.toFixed(1)}
                      ? 0.6 + 0.4 * sin(time * (0.8 + seed * 1.6) + seed * 40.0)
                      : 0.8
                        + 0.12 * sin(time * 9.0 + seed * 17.0)
                        + 0.08 * sin(time * 23.0 + seed * 5.0);
                vColor *= twinkle;`,
            )
            .replace('#include <project_vertex>', placed)
            .replace('gl_PointSize = size;', pointSize);
    };
    // The mirrors all share one program, each with uniforms of its own.
    material.customProgramCacheKey = () => (mirror ? 'shine' : 'glow');

    return material;
}

/**
 * A bulb seen from afar: a bright core in a soft halo. Its shine on the floor
 * is a streak instead, drawn out up and down the screen, towards you.
 */
function glowTexture(isShine: boolean): THREE.CanvasTexture {
    const size = 64;
    const { canvas, context } = canvas2d(size, size);

    if (isShine) {
        const narrow = 0.3;
        context.setTransform(narrow, 0, 0, 1, (size * (1 - narrow)) / 2, 0);
    }

    const glow = context.createRadialGradient(
        size / 2,
        size / 2,
        0,
        size / 2,
        size / 2,
        size / 2,
    );
    glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
    glow.addColorStop(0.12, 'rgba(255, 255, 255, 0.95)');
    glow.addColorStop(0.3, 'rgba(255, 255, 255, 0.35)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, size, size);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    return texture;
}
