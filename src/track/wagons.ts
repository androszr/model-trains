import type { Point2 } from './types';

/**
 * A loop that can say where you are after travelling `distance` along it.
 *
 * This is the shape the Track path card's loop-wide sampler must satisfy —
 * structurally, so nothing here imports it. `length` is the loop's arc
 * length; `poseAt` takes a distance in `[0, length)` and returns the
 * board-space point there and the unit tangent in the direction of travel.
 */
export interface PathSampler {
  readonly length: number;
  poseAt(distance: number): { point: Point2; tangent: Point2 };
}

/** Wagons coupled behind the locomotive when the game opens. */
export const WAGON_COUNT = 3;
/** The most wagons the row lets you couple. */
export const MAX_WAGON_COUNT = 8;
/** Buffer to buffer, along the track, in board units. */
export const WAGON_LENGTH = 0.5;
/** Body width, a little over the gauge. */
export const WAGON_WIDTH = 0.26;
/** Distance along the track between a wagon's two bogie (axle-group) points. */
export const BOGIE_SPAN = 0.34;
/** Buffer-to-buffer gap between neighbouring vehicles, measured along the track. */
export const COUPLING_GAP = 0.08;
/** Front-to-front spacing of consecutive wagons. */
export const WAGON_PITCH = WAGON_LENGTH + COUPLING_GAP;

/** Wraps any distance, negative or past the end, into `[0, length)`. */
export function wrapDistance(distance: number, length: number): number {
  return ((distance % length) + length) % length;
}

/**
 * Where one wagon sits. `position` is the midpoint of its two bogie points;
 * `yaw` is the rotation about +y that turns a body modelled along +x to face
 * from the rear bogie to the front one (rotating +x about +y by θ gives
 * `(cos θ, −sin θ)` in `(x, z)`, as `sleeperPlacements` documents).
 */
export interface WagonPose {
  position: Point2;
  yaw: number;
  frontBogie: Point2;
  rearBogie: Point2;
}

/**
 * The poses of `count` wagons trailing a locomotive whose rear buffer is
 * `locoRearDistance` along `path`. Coupling `k` (coupling 0 is engine → first
 * wagon) is `COUPLING_GAP + extraGaps[k]` long, a missing entry counting as 0,
 * so wagon `k`'s front is `locoRearDistance − Σ_{j≤k} gap_j − k · WAGON_LENGTH`.
 * With no `extraGaps` that is `locoRearDistance − COUPLING_GAP − k · WAGON_PITCH`.
 * A pure function of its inputs: stop, speed changes and reverse need nothing extra.
 */
export function wagonPoses(
  path: PathSampler,
  locoRearDistance: number,
  count = WAGON_COUNT,
  extraGaps: readonly number[] = [],
): WagonPose[] {
  const poses: WagonPose[] = [];
  const overhang = (WAGON_LENGTH - BOGIE_SPAN) / 2;
  let front = locoRearDistance;
  for (let k = 0; k < count; k += 1) {
    front -= COUPLING_GAP + (extraGaps[k] ?? 0);
    const frontAt = front - overhang;
    const rearAt = frontAt - BOGIE_SPAN;
    const frontBogie = path.poseAt(wrapDistance(frontAt, path.length)).point;
    const rearBogie = path.poseAt(wrapDistance(rearAt, path.length)).point;
    poses.push({
      position: { x: (frontBogie.x + rearBogie.x) / 2, z: (frontBogie.z + rearBogie.z) / 2 },
      yaw: Math.atan2(-(frontBogie.z - rearBogie.z), frontBogie.x - rearBogie.x),
      frontBogie: { x: frontBogie.x, z: frontBogie.z },
      rearBogie: { x: rearBogie.x, z: rearBogie.z },
    });
    front -= WAGON_LENGTH;
  }
  return poses;
}
