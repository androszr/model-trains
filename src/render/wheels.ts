import { BoxGeometry, type Material, Mesh, type Object3D } from 'three';
import { crankOffset } from '../track/wheels';

/** A wheel's mark sits this fraction of the radius out from the hub. */
export const WHEEL_MARK_OFFSET = 0.55;
/** The name of the mark mesh, a child of its wheel. */
export const WHEEL_MARK_NAME = 'mark';

/** How far a mark stands proud of each face of its wheel. */
export const WHEEL_MARK_PROUD = 0.002;

/**
 * Adds a small block to `wheel` so its turning can be seen, and returns it.
 * The wheel is a closed cylinder of `width` whose axle is its local y, so its
 * local x lies in the face; the block runs along the axle right through the
 * wheel and stands `WHEEL_MARK_PROUD` out of both faces — anything thinner
 * would be hidden inside the opaque wheel. Its long side is the axle, so the
 * spin never turns it away. With the wheel's `rotation.x = π/2` and no spin
 * the mark sits at the front of the wheel (the vehicle's +x) at hub height.
 * `phase` turns it ahead of that by the same angle as `crankOffset`. A wheel-local
 * point `(px, 0, pz)` lands, at forward roll `θ`, at
 * `(px·cos θ − pz·sin θ, −(px·sin θ + pz·cos θ))` in the model's `(x, y)`
 * relative to the axle, so the pin's `up` is local `−z`.
 */
export function addWheelMark(wheel: Mesh, radius: number, width: number, material: Material, phase = 0): Mesh {
  const size = 0.3 * radius;
  const mark = new Mesh(new BoxGeometry(size, width + 2 * WHEEL_MARK_PROUD, size), material);
  mark.name = WHEEL_MARK_NAME;
  mark.castShadow = true;
  mark.receiveShadow = true;
  const pin = crankOffset(0, WHEEL_MARK_OFFSET * radius, phase);
  mark.position.set(pin.along, 0, -pin.up);
  wheel.add(mark);
  return mark;
}

/**
 * Turns every wheel under `root` (every object named `wheel-…`) to `angle`,
 * the forward roll from `advanceWheelAngle`. The one place that knows the
 * spin sign. three.js's default Euler order is XYZ, so `rotation.y` is
 * applied before the `rotation.x = π/2` tilt: changing it spins the wheel
 * about its own axle. `Rx(π/2)` maps the axle onto +z, and a positive turn
 * about +z carries the wheel's bottom toward +x — a wheel rolling backwards.
 * Rolling forward by `angle` is therefore a spin of `−angle`.
 */
export function spinWheels(root: Object3D, angle: number): void {
  root.traverse((o) => {
    if (o.name.startsWith('wheel-')) o.rotation.set(Math.PI / 2, -angle, 0);
  });
}
