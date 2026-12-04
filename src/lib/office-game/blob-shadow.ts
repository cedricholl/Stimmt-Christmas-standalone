import * as THREE from 'three';
import { canvas2d } from './canvas';

/**
 * A soft, round shadow on what something stands on: for what moves (you,
 * the bobbing elf hats, the phone), which the shadow maps, drawn once, can't
 * follow. A flat disc, dark in the middle and fading out to its edge, lying
 * just above the surface. It's only seen: clicks and shadows go through it.
 */

/** How dark it is in its middle, at most. */
const DARKEST = 0.45;
/** Lifted this far (m) off the surface, so it doesn't flicker against it. */
const LIFT = 0.004;
/** How many pixels across its picture is. */
const TEXTURE_SIZE = 64;

let texture: THREE.CanvasTexture | null = null;

export type BlobShadow = {
    object: THREE.Mesh;
    /**
     * Lays it on the surface at `ground` (m) under (x, z), with what throws
     * it `height` (m) above that: the higher, the bigger and fainter it is,
     * and from `fadesAt` up there's none.
     */
    fall: (x: number, ground: number, z: number, height: number) => void;
};

/** A shadow this wide (m) round, for something standing right on it. */
export function blobShadow(radius: number, fadesAt: number): BlobShadow {
    const material = new THREE.MeshBasicMaterial({
        map: shadowTexture(),
        color: 0x000000,
        transparent: true,
        opacity: DARKEST,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
    });
    const object = new THREE.Mesh(
        new THREE.CircleGeometry(radius, 24).rotateX(-Math.PI / 2),
        material,
    );
    object.castShadow = false;
    object.receiveShadow = false;
    // Only seen: it's never in the way of a click.
    object.raycast = () => {};

    return {
        object,
        fall: (x, ground, z, height) => {
            const rise = THREE.MathUtils.clamp(height / fadesAt, 0, 1);
            object.position.set(x, ground + LIFT, z);
            object.scale.setScalar(1 + rise * 0.6);
            material.opacity = DARKEST * (1 - rise);
            object.visible = rise < 1;
        },
    };
}

/** The shadow's picture, shared by all of them: a soft dark dot. */
function shadowTexture(): THREE.CanvasTexture {
    if (texture) {
        return texture;
    }

    const { canvas, context } = canvas2d(TEXTURE_SIZE, TEXTURE_SIZE);
    const middle = TEXTURE_SIZE / 2;
    const gradient = context.createRadialGradient(
        middle,
        middle,
        0,
        middle,
        middle,
        middle,
    );
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
    gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.6)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    return texture;
}
