import * as THREE from 'three';

/**
 * What the shiny Christmas things reflect: baubles, ribbons, bows and toys
 * (the decorations' PBR materials; the office's own keep their shading).
 * Not the office itself, which would cost a render of it, but
 * a small made-up room that looks like it from afar: warm brown walls, a
 * warm lamp above, a string of coloured bulbs round it and a cool, moonlit
 * window. Blurred once into an environment map when the level loads.
 */

/**
 * The room's walls, and how bright its lamp, bulbs and window are: bright
 * enough to glint, not so bright that every bauble blooms into a haze.
 */
const WALLS = 0x3a2416;
const LAMP = 0xffc98a;
const LAMP_BRIGHTNESS = 1.6;
const BULBS = [0xff3b30, 0x2bd46b, 0xffb000, 0x3d8bff, 0xffc978];
const BULB_BRIGHTNESS = 2.5;
const BULB_COUNT = 36;
const WINDOW = 0x5a78b8;
const WINDOW_BRIGHTNESS = 0.8;
/** How much the reflections are blurred: a little, as on polished glass. */
const BLUR = 0.02;

export function warmReflections(
    renderer: THREE.WebGLRenderer,
): THREE.WebGLRenderTarget {
    const room = new THREE.Scene();
    const bright = (hex: number, brightness: number): THREE.MeshBasicMaterial =>
        new THREE.MeshBasicMaterial({
            color: new THREE.Color(hex).multiplyScalar(brightness),
        });

    room.add(
        new THREE.Mesh(
            new THREE.BoxGeometry(10, 4, 10),
            new THREE.MeshBasicMaterial({ color: WALLS, side: THREE.BackSide }),
        ),
    );

    const lamp = new THREE.Mesh(
        new THREE.PlaneGeometry(2.4, 2.4).rotateX(Math.PI / 2),
        bright(LAMP, LAMP_BRIGHTNESS),
    );
    lamp.position.y = 1.95;

    const moonlit = new THREE.Mesh(
        new THREE.PlaneGeometry(3, 1.6),
        bright(WINDOW, WINDOW_BRIGHTNESS),
    );
    moonlit.position.set(0, 0.4, -4.95);

    room.add(lamp, moonlit);

    // A string of bulbs sagging round the walls, a little below the ceiling.
    const bulb = new THREE.SphereGeometry(0.07, 8, 6);

    for (let i = 0; i < BULB_COUNT; i++) {
        const turn = (i / BULB_COUNT) * Math.PI * 2;
        const sag = Math.abs(Math.sin(turn * 4)) * 0.25;
        const mesh = new THREE.Mesh(
            bulb,
            bright(BULBS[i % BULBS.length], BULB_BRIGHTNESS),
        );
        mesh.position.set(
            Math.cos(turn) * 4.7,
            1.5 - sag,
            Math.sin(turn) * 4.7,
        );
        room.add(mesh);
    }

    const generator = new THREE.PMREMGenerator(renderer);
    const reflections = generator.fromScene(room, BLUR);
    generator.dispose();

    room.traverse((object) => {
        if (object instanceof THREE.Mesh) {
            object.geometry.dispose();
            (object.material as THREE.Material).dispose();
        }
    });

    return reflections;
}
