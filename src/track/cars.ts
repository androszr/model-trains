/**
 * The cars on the road as pure frame state: each has a nose position and a
 * speed along the road's drive; they speed up to a cruising speed, brake in
 * time for the car ahead or a closed stop line, never pass either, and
 * re-enter at the near end once their tail has left the far end. Renderer-free.
 */
import { LANE_OFFSET, STOP_LINE_SETBACK } from './constants';
import type { CrossingState } from './crossings';
import { MAX_STEP_SECONDS } from './motion';
import type { RoadPath } from './roadPath';
import type { Point2 } from './types';

export const CAR_COUNT = 3;
/** Nose to tail, in cells. */
export const CAR_LENGTH = 0.3;
export const CAR_WIDTH = 0.16;
/** Nose to tail gap between two cars at rest. */
export const CAR_GAP = 0.12;
/** Cruising speed, cells per second. */
export const CAR_SPEED = 0.8;
export const CAR_ACCELERATION = 0.8;
export const CAR_BRAKING = 1.6;

/** `distance` is the car's nose along the drive; `id` names the car's body, kept through the wrap. */
export interface Car {
  readonly distance: number;
  readonly speed: number;
  readonly id?: number;
}

/** Sorted by `distance`, descending: index 0 leads. */
export type CarsState = readonly Car[];

export interface StopLine {
  readonly at: number;
  readonly closed: boolean;
}

export interface CarPose {
  position: Point2;
  yaw: number;
  distance: number;
  /** Which car body takes this pose; absent means the pose's own index. */
  id?: number;
}

const EPSILON = 1e-6;

/** Cars spaced evenly along the drive, the first one furthest on, all at rest. */
export function createCars(routeLength: number, count = CAR_COUNT): CarsState {
  const cars: Car[] = [];
  for (let k = 0; k < count; k += 1) {
    cars.push({ distance: routeLength - ((k + 0.5) * routeLength) / count, speed: 0, id: k });
  }
  return cars;
}

/** The two stop lines either side of a crossing's road piece; `forward` serves traffic in route order. */
export function stopLines(path: RoadPath, roadPieceId: string): { forward: number; reverse: number } | undefined {
  const i = path.pieceIds.indexOf(roadPieceId);
  if (i < 0) return undefined;
  const start = path.starts[i] ?? 0;
  const next = path.starts[i + 1] ?? path.length;
  const centre = start + (next - start) / 2;
  return { forward: centre - STOP_LINE_SETBACK, reverse: centre + STOP_LINE_SETBACK };
}

/** Whether cars must hold: the lamps are flashing or the arms are anywhere but fully up. */
export function crossingClosed(state: CrossingState): boolean {
  return state.warning !== null || state.barrier < 1;
}

/** A crossing on the road: its stop line, and the live crossing entry whose `state` the loop replaces each frame. */
export interface RoadCrossing {
  readonly at: number;
  readonly crossing: { readonly state: CrossingState };
}

/** The stop lines as they stand now: each reads its crossing's state at call time, never a copy. */
export function crossingStops(entries: readonly RoadCrossing[]): StopLine[] {
  return entries.map((e) => ({ at: e.at, closed: crossingClosed(e.crossing.state) }));
}

/** One frame. `dt` is capped like the throttle's, so a hidden tab cannot fling the cars. */
export function stepCars(cars: CarsState, dt: number, stops: readonly StopLine[], routeLength: number): CarsState {
  const step = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), MAX_STEP_SECONDS);
  if (step === 0) return cars;
  const next: Car[] = [];
  for (let k = 0; k < cars.length; k += 1) {
    const car = cars[k] as Car;
    const leader = next[k - 1];
    let limit = leader ? leader.distance - CAR_LENGTH - CAR_GAP : Number.POSITIVE_INFINITY;
    for (const stop of stops) {
      if (stop.closed && car.distance <= stop.at + EPSILON) limit = Math.min(limit, stop.at);
    }
    const room = limit - car.distance;
    const target = Math.min(CAR_SPEED, Math.sqrt(2 * CAR_BRAKING * Math.max(0, room)));
    let speed = Math.max(0, Math.min(car.speed + CAR_ACCELERATION * step, Math.max(car.speed - CAR_BRAKING * step, target)));
    let distance = car.distance + speed * step;
    if (distance >= limit) {
      distance = limit;
      speed = 0;
    }
    next.push({ ...car, distance, speed });
  }
  // A car whose tail has left the far end comes back on behind the rearmost.
  const out: Car[] = [];
  const gone: Car[] = [];
  for (const car of next) (car.distance - CAR_LENGTH > routeLength ? gone : out).push(car);
  for (const car of gone) {
    const last = out[out.length - 1];
    out.push({ ...car, distance: Math.min(0, last ? last.distance - CAR_LENGTH - CAR_GAP : 0) });
  }
  return out;
}

/** Board-space poses of the cars, each centred on its body and keeping to its lane. */
export function carPoses(path: RoadPath, cars: CarsState): CarPose[] {
  return cars.map((car) => {
    const pose = path.poseAt(car.distance - CAR_LENGTH / 2, LANE_OFFSET);
    const placed: CarPose = { position: pose.point, yaw: pose.heading, distance: car.distance - CAR_LENGTH / 2 };
    if (car.id !== undefined) placed.id = car.id;
    return placed;
  });
}
