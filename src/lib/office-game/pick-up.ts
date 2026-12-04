import * as THREE from 'three';

/**
 * Picking something up with a click: what you aim the crosshair at, from
 * close enough, with nothing in the way. The elf hats and the phone are
 * found like this, not by walking into them, and the shiba's head is
 * clicked like this.
 */

/** How far (m) from your eyes you can pick something up. */
export const PICK_UP_REACH = 2.5;
/** Set on what moves with you: never in the way of your own hands. */
const IS_YOU = 'isYou';

/**
 * Marks what moves with you, Santa's body and the dart in your hand, so it's
 * never in the way of what you aim at. Only this is passed over, not all
 * that's near your eyes: standing against a wall, looking down past it, the
 * wall is right in front of you and still in the way.
 */
export function markAsYou(object: THREE.Object3D): void {
    object.userData[IS_YOU] = true;
}

const hitAt = new THREE.Vector3();

/**
 * How far (m) along the `raycaster` it hits a ball this big round `middle`
 * (world, m), or null if it misses or the ball is out of reach.
 */
export function reachOf(
    raycaster: THREE.Raycaster,
    middle: THREE.Vector3,
    radius: number,
): number | null {
    const { ray } = raycaster;

    if (!ray.intersectSphere(new THREE.Sphere(middle, radius), hitAt)) {
        return null;
    }

    const distance = hitAt.distanceTo(ray.origin);

    return distance <= PICK_UP_REACH ? distance : null;
}

/**
 * Whether the `raycaster` points into `box` (world, m) round `target`,
 * within reach, with nothing else in the `scene` in the way before it: what
 * sits on the target, inside the box (the Santa hat on the shiba's head),
 * counts as part of it.
 */
export function isAimedAt(
    raycaster: THREE.Raycaster,
    scene: THREE.Object3D,
    target: THREE.Object3D,
    box: THREE.Box3,
): boolean {
    const { ray } = raycaster;

    if (!ray.intersectBox(box, hitAt)) {
        return false;
    }

    const distance = hitAt.distanceTo(ray.origin);

    return (
        distance <= PICK_UP_REACH &&
        !isInTheWay(raycaster, scene, target, distance)
    );
}

/**
 * Whether anything you can see in the `scene`, other than what's being
 * picked up (`target`), is between your eyes and this far (m) along the
 * `raycaster`: a wall, a table top, a box, and glass too, as you can't reach
 * through a window. Lights and snow, which aren't solid shapes, don't count.
 */
export function isInTheWay(
    raycaster: THREE.Raycaster,
    scene: THREE.Object3D,
    target: THREE.Object3D,
    distance: number,
): boolean {
    return firstInTheWay(raycaster, scene, [target], distance) !== null;
}

/**
 * The first thing you can see in the `scene` along the `raycaster`, from
 * `nearest` (m) to `distance` (m), other than you (see `markAsYou`), what's
 * in `except` and what hangs from those; as `isInTheWay` sees it.
 */
export function firstInTheWay(
    raycaster: THREE.Raycaster,
    scene: THREE.Object3D,
    except: THREE.Object3D[],
    distance = Infinity,
    nearest = 0,
): THREE.Intersection | null {
    const [near, far] = [raycaster.near, raycaster.far];
    raycaster.near = nearest;
    raycaster.far = distance;
    const hits = raycaster.intersectObject(scene, true);
    [raycaster.near, raycaster.far] = [near, far];

    return (
        hits.find(({ object }) => {
            if (!(object instanceof THREE.Mesh) || !isShown(object)) {
                return false;
            }

            for (let at: THREE.Object3D | null = object; at; at = at.parent) {
                if (except.includes(at) || at.userData[IS_YOU]) {
                    return false;
                }
            }

            const materials = Array.isArray(object.material)
                ? object.material
                : [object.material];

            return materials.some((material) => material.visible);
        }) ?? null
    );
}

/** Whether an object and everything it hangs from is shown. */
function isShown(object: THREE.Object3D): boolean {
    for (let at: THREE.Object3D | null = object; at; at = at.parent) {
        if (!at.visible) {
            return false;
        }
    }

    return true;
}
