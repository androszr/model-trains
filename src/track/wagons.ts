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
  /** `false` for a route that does not wrap: `wagonPoses` then hands `poseAt` the distance as it is. */
  readonly wraps?: boolean;
  poseAt(distance: number): { point: Point2; tangent: Point2; y?: number };
}

/** Wagons coupled behind the locomotive when the game opens. */
export const WAGON_COUNT = 3;
/** The most wagons the row lets you couple. */
export const MAX_WAGON_COUNT = 8;
/** What a wagon carries on the shared frame. */
export type WagonKind = 'open' | 'coal' | 'tanker' | 'brake';

const CYCLE: readonly WagonKind[] = ['coal', 'tanker', 'open'];

/** Which kind stands at each position of a goods train of `count`: the last is the brake van, the rest cycle coal, tanker, open; one wagon is coal. */
export function consistKinds(count: number): WagonKind[] {
  if (count <= 0) return [];
  if (count === 1) return ['coal'];
  return Array.from({ length: count }, (_, i) => (i === count - 1 ? 'brake' : (CYCLE[i % CYCLE.length] ?? 'open')));
}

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

/** One vehicle's buffer-to-buffer length and the distance between its two bogie points. */
export interface VehicleSize {
  readonly length: number;
  readonly bogieSpan: number;
}
/** The goods wagon's size; a missing entry in `wagonPoses`' `sizes` means this. */
export const WAGON_SIZE: VehicleSize = { length: WAGON_LENGTH, bogieSpan: BOGIE_SPAN };
/**
 * A passenger coach, buffer to buffer: 1.6 wagons. Working, on the layout's one
 * curve radius r = 0.5 with half-span 0.28 and body half-width 0.13: the
 * body's outer corner stands at most sqrt(0.4142^2 + 0.4^2) - 0.5 + 0.13 = 0.21
 * from the centreline, inside the 0.25 the platform and tunnel are built to.
 */
export const COACH_LENGTH = 0.8;
/** A coach's bogie span, 0.7 of its length (a wagon's is 0.68); the end overhang is 0.12. */
export const COACH_BOGIE_SPAN = 0.56;
/**
 * Axle to axle within one coach bogie. The outermost axle stands 0.335 from the
 * coach centre, its wheel's edge 0.37, inside the body's half-length 0.38.
 */
export const COACH_BOGIE_WHEELBASE = 0.11;
/** The coach's size, for `wagonPoses`' `sizes`. */
export const COACH_SIZE: VehicleSize = { length: COACH_LENGTH, bogieSpan: COACH_BOGIE_SPAN };

/** Wraps any distance, negative or past the end, into `[0, length)`. */
export function wrapDistance(distance: number, length: number): number {
  return ((distance % length) + length) % length;
}

/**
 * The turn, in radians about +y, from a body facing `yaw` to the track heading
 * along `tangent`, wrapped into (−π, π]: what a bogie must yaw to follow the rails.
 */
export function bogieTurn(tangent: Point2, yaw: number): number {
  const d = Math.atan2(-tangent.z, tangent.x) - yaw;
  return Math.atan2(Math.sin(d), Math.cos(d)) || 0;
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
  /** Height of the body's centre above the grass: the mean of the two bogie heights. */
  y: number;
  /** Tilt in radians, nose-up positive from the rear bogie to the front one. */
  pitch: number;
  /** Radians about +y: the turn from the body's yaw to the track's heading under the front bogie; 0 on a straight. */
  frontBogieTurn: number;
  /** As `frontBogieTurn`, under the rear bogie. */
  rearBogieTurn: number;
}

/**
 * The poses of `count` wagons trailing a locomotive whose rear buffer is
 * `locoRearDistance` along `path`. Coupling `k` (coupling 0 is engine → first
 * wagon) is `COUPLING_GAP + extraGaps[k]` long, a missing entry counting as 0,
 * so vehicle `k`'s front is `locoRearDistance − Σ_{j≤k} gap_j − Σ_{j<k} length_j`,
 * where vehicle `j`'s length is `sizes[j]?.length`, a missing entry being a wagon
 * (`WAGON_SIZE`).
 * With no `extraGaps` that is `locoRearDistance − COUPLING_GAP − k · WAGON_PITCH`.
 * A pure function of its inputs: stop, speed changes and reverse need nothing extra.
 */
export function wagonPoses(
  path: PathSampler,
  locoRearDistance: number,
  count = WAGON_COUNT,
  extraGaps: readonly number[] = [],
  sizes: readonly VehicleSize[] = [],
): WagonPose[] {
  const poses: WagonPose[] = [];
  let front = locoRearDistance;
  for (let k = 0; k < count; k += 1) {
    front -= COUPLING_GAP + (extraGaps[k] ?? 0);
    const size = sizes[k] ?? WAGON_SIZE;
    const overhang = (size.length - size.bogieSpan) / 2;
    const frontAt = front - overhang;
    const rearAt = frontAt - size.bogieSpan;
    const frontPose = path.poseAt(path.wraps === false ? frontAt : wrapDistance(frontAt, path.length));
    const rearPose = path.poseAt(path.wraps === false ? rearAt : wrapDistance(rearAt, path.length));
    const frontBogie = frontPose.point;
    const rearBogie = rearPose.point;
    const frontY = frontPose.y ?? 0;
    const rearY = rearPose.y ?? 0;
    const yaw = Math.atan2(-(frontBogie.z - rearBogie.z), frontBogie.x - rearBogie.x);
    poses.push({
      position: { x: (frontBogie.x + rearBogie.x) / 2, z: (frontBogie.z + rearBogie.z) / 2 },
      yaw,
      frontBogie: { x: frontBogie.x, z: frontBogie.z },
      rearBogie: { x: rearBogie.x, z: rearBogie.z },
      y: (frontY + rearY) / 2 || 0,
      pitch: Math.atan2(frontY - rearY, Math.hypot(frontBogie.x - rearBogie.x, frontBogie.z - rearBogie.z)) || 0,
      frontBogieTurn: bogieTurn(frontPose.tangent, yaw),
      rearBogieTurn: bogieTurn(rearPose.tangent, yaw),
    });
    front -= size.length;
  }
  return poses;
}

/**
 * The two ends of the whole train along its path: `front` is the engine's
 * nose, `rear` the last wagon's rear buffer. The engine is placed by its
 * centre at `locoDistance`, and the couplings and lengths are the ones
 * `wagonPoses` sums, so the span and the placement cannot disagree.
 */
export function trainSpan(
  locoDistance: number,
  locoLength: number,
  count = WAGON_COUNT,
  extraGaps: readonly number[] = [],
  sizes: readonly VehicleSize[] = [],
): { rear: number; front: number } {
  let rear = locoDistance - locoLength / 2;
  for (let k = 0; k < count; k += 1) {
    rear -= COUPLING_GAP + (extraGaps[k] ?? 0) + (sizes[k] ?? WAGON_SIZE).length;
  }
  return { rear, front: locoDistance + locoLength / 2 };
}

/**
 * The centre of every vehicle of the train along its path: the engine's first
 * (`locoDistance`), then each wagon's or coach's (its front minus half its
 * length), summed exactly as `wagonPoses` and `trainSpan` sum.
 */
export function vehicleCentres(
  locoDistance: number,
  locoLength: number,
  count = WAGON_COUNT,
  extraGaps: readonly number[] = [],
  sizes: readonly VehicleSize[] = [],
): number[] {
  const centres = [locoDistance];
  let front = locoDistance - locoLength / 2;
  for (let k = 0; k < count; k += 1) {
    const length = (sizes[k] ?? WAGON_SIZE).length;
    front -= COUPLING_GAP + (extraGaps[k] ?? 0);
    centres.push(front - length / 2);
    front -= length;
  }
  return centres;
}
