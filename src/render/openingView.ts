/**
 * The close view the game opens on, and Follow train's glide in to the same distance. Pure and
 * renderer-free: the caller writes the results into the camera.
 */
import { type Offset, startOffset } from './cameraInput';

/** How far the camera stands from the train, in board units: near enough to see the engine and its wagons. */
export const OPENING_DISTANCE = 9;
/** Time constant of the glide in, in seconds. */
export const APPROACH_SECONDS = 0.15;
/** Within this of the goal the camera lands on it. */
const SNAP_DISTANCE = 0.05;

/** The opening camera offset from the train: `startOffset`'s angle, `OPENING_DISTANCE` held within the limits. */
export function openingOffset(minDistance: number, maxDistance: number): Offset {
  return startOffset(Math.min(maxDistance, Math.max(minDistance, OPENING_DISTANCE)));
}

/**
 * One frame of coming close: the offset keeps its direction while its length closes on `goalDistance`.
 * An offset already no longer than the goal is left alone, so a closer view is never pushed out.
 */
export function approachOffset(offset: Offset, goalDistance: number, dt: number): { offset: Offset; done: boolean } {
  const length = Math.hypot(offset.x, offset.y, offset.z);
  if (length <= goalDistance) return { offset, done: true };
  const left = (length - goalDistance) * Math.exp(-Math.max(0, dt) / APPROACH_SECONDS);
  const done = left <= SNAP_DISTANCE;
  const scale = (done ? goalDistance : goalDistance + left) / length;
  return { offset: { x: offset.x * scale, y: offset.y * scale, z: offset.z * scale }, done };
}
