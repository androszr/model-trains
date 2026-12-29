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
  /** Height above the road's surface where the road climbs, in board units; absent = 0. */
  y?: number;
  /** Nose-up tilt in radians along the car's own heading; absent = 0. */
  pitch?: number;
}

const EPSILON = 1e-6;

/** Cars spaced evenly along the drive, the first one furthest on, all at rest. */
export function createCars(routeLength: number, count = CAR_COUNT, firstId = 0): CarsState {
  const cars: Car[] = [];
  for (let k = 0; k < count; k += 1) {
    cars.push({ distance: routeLength - ((k + 0.5) * routeLength) / count, speed: 0, id: firstId + k });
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
    const placed: CarPose = { position: pose.point, yaw: pose.heading, distance: car.distance - CAR_LENGTH / 2, y: pose.y ?? 0, pitch: pose.pitch ?? 0 };
    if (car.id !== undefined) placed.id = car.id;
    return placed;
  });
}

/**
 * Two streams of cars. The reverse stream runs the same `stepCars` on a mirrored
 * distance `m = routeLength - d` (`d` the drive distance of a nose), so increasing
 * `m` drives against route order.
 */
export interface Traffic {
  readonly forward: CarsState;
  readonly reverse: CarsState;
}

/** `count` cars each way; the reverse ids follow the forward ones, so the streams never share a body. */
export function createTraffic(routeLength: number, count = CAR_COUNT): Traffic {
  return { forward: createCars(routeLength, count), reverse: createCars(routeLength, count, count) };
}

/** One frame for both streams. */
export function stepTraffic(
  traffic: Traffic,
  dt: number,
  stops: { readonly forward: readonly StopLine[]; readonly reverse: readonly StopLine[] },
  routeLength: number,
): Traffic {
  return {
    forward: stepCars(traffic.forward, dt, stops.forward, routeLength),
    reverse: stepCars(traffic.reverse, dt, stops.reverse, routeLength),
  };
}

/** A crossing on the road with both of its stop lines, in drive coordinates. */
export interface TrafficCrossing {
  readonly stop: { readonly forward: number; readonly reverse: number };
  readonly crossing: { readonly state: CrossingState };
}

/** Both streams' stop lines as they stand now (the reverse ones mirrored); each reads its crossing's state at call time. */
export function trafficStops(
  entries: readonly TrafficCrossing[],
  routeLength: number,
): { forward: StopLine[]; reverse: StopLine[] } {
  return {
    forward: crossingStops(entries.map((e) => ({ at: e.stop.forward, crossing: e.crossing }))),
    reverse: crossingStops(entries.map((e) => ({ at: routeLength - e.stop.reverse, crossing: e.crossing }))),
  };
}

/** Poses of both streams: the reverse cars in the opposite lane, turned round, `distance` in drive coordinates. */
export function trafficPoses(path: RoadPath, traffic: Traffic): CarPose[] {
  const back = traffic.reverse.map((car) => {
    const centre = path.length - (car.distance - CAR_LENGTH / 2);
    const pose = path.poseAt(centre, -LANE_OFFSET);
    // These cars face back along the drive, so the nose tilts the other way.
    const placed: CarPose = { position: pose.point, yaw: pose.heading + Math.PI, distance: centre, y: pose.y ?? 0, pitch: -(pose.pitch ?? 0) || 0 };
    if (car.id !== undefined) placed.id = car.id;
    return placed;
  });
  return [...carPoses(path, traffic.forward), ...back];
}
