/**
 * How far a wheel has turned, from the distance its vehicle has rolled. Pure;
 * no rendering types.
 */

/** One full turn, in radians. Wheel angles are kept in `[0, TAU)`. */
export const TAU = 2 * Math.PI;

/**
 * Rolling without slipping: a wheel of `radius` that rolls `stepDistance`
 * turns by `stepDistance / radius` radians. A positive angle means the wheel
 * has rolled forward along the model's nose; the render layer owns the sign
 * of the mesh rotation. The result is wrapped to `[0, TAU)`. A radius that is
 * not positive, or a step or angle that is not finite, leaves the angle as it
 * was (0 when the angle itself is not a number).
 */
export function advanceWheelAngle(angle: number, stepDistance: number, radius: number): number {
  if (!(radius > 0) || !Number.isFinite(radius) || !Number.isFinite(stepDistance) || !Number.isFinite(angle)) {
    return Number.isFinite(angle) ? angle : 0;
  }
  const wrapped = (((angle + stepDistance / radius) % TAU) + TAU) % TAU;
  // Floating point can land exactly on TAU for a tiny negative input.
  return wrapped >= TAU ? 0 : wrapped;
}
