import { describe, expect, it } from 'vitest';
import { sampleLayout } from '../layouts/sample';
import {
  CAR_ACCELERATION,
  CAR_GAP,
  CAR_LENGTH,
  CAR_SPEED,
  type Car,
  carPoses,
  createCars,
  crossingClosed,
  crossingStops,
  type CarsState,
  createTraffic,
  stepCars,
  stepTraffic,
  trafficPoses,
  trafficStops,
  type Traffic,
  type TrafficCrossing,
  type StopLine,
  stopLines,
} from './cars';
import { type CrossingState, createCrossingState, stepCrossing } from './crossings';
import { LANE_OFFSET } from './constants';
import { MAX_STEP_SECONDS } from './motion';
import { buildRoadPath, type RoadPath } from './roadPath';
import { roadHumpLayout } from './testLayouts';

const FRAME = 1 / 60;
const SPACING = CAR_LENGTH + CAR_GAP;
const at = (cars: CarsState, i: number): Car => {
  const car = cars[i];
  if (!car) throw new Error(`no car ${i}`);
  return car;
};
const run = (cars: CarsState, seconds: number, stops: readonly StopLine[], length = 100): CarsState => {
  let state = cars;
  for (let i = 0; i < Math.round(seconds * 60); i += 1) state = stepCars(state, FRAME, stops, length);
  return state;
};
const closedAt = (x: number): StopLine[] => [{ at: x, closed: true }];

describe('createCars', () => {
  it('spaces the cars out, at rest', () => {
    const cars = createCars(17, 3);
    expect(cars.map((c) => c.distance)).toEqual([17 - 17 / 6, 17 - 51 / 6, 17 - 85 / 6]);
    expect(cars.every((c) => c.speed === 0)).toBe(true);
  });
});

describe('stepCars', () => {
  it('speeds up by the acceleration from rest', () => {
    const next = stepCars([{ distance: 10, speed: 0 }], FRAME, [], 100);
    expect(at(next, 0).speed).toBeCloseTo(CAR_ACCELERATION / 60, 9);
  });

  it('reaches the cruising speed and never exceeds it', () => {
    let state: CarsState = [{ distance: 1, speed: 0 }];
    for (let i = 0; i < 300; i += 1) {
      state = stepCars(state, FRAME, [], 1000);
      expect(at(state, 0).speed).toBeLessThanOrEqual(CAR_SPEED + 1e-12);
    }
    expect(at(state, 0).speed).toBe(CAR_SPEED);
  });

  it('halts a fixed gap behind a stopped car and never closes it', () => {
    let state: CarsState = [
      { distance: 10, speed: 0 },
      { distance: 8, speed: 0 },
    ];
    for (let i = 0; i < 600; i += 1) {
      state = stepCars([{ distance: 10, speed: 0 }, at(state, 1)], FRAME, [], 100);
      expect(at(state, 0).distance - at(state, 1).distance).toBeGreaterThanOrEqual(SPACING - 1e-6);
    }
    expect(at(state, 0).distance - at(state, 1).distance).toBeCloseTo(SPACING, 6);
    expect(at(state, 1).speed).toBe(0);
  });

  it('stops with its nose on a closed stop line and never passes it', () => {
    let state: CarsState = [{ distance: 3, speed: 0.8 }];
    for (let i = 0; i < 600; i += 1) {
      state = stepCars(state, FRAME, closedAt(5), 100);
      expect(at(state, 0).distance).toBeLessThanOrEqual(5 + 1e-9);
    }
    expect(at(state, 0).distance).toBeCloseTo(5, 6);
    expect(at(state, 0).speed).toBe(0);
  });

  it('keeps going when it is already past a closed line', () => {
    const next = stepCars([{ distance: 5.01, speed: 0.8 }], FRAME, closedAt(5), 100);
    expect(at(next, 0).distance).toBeGreaterThan(5.01);
    expect(at(next, 0).speed).toBeGreaterThan(0);
  });

  it('three cars queue at a closed stop line nose to tail', () => {
    const state = run(
      [
        { distance: 4, speed: 0 },
        { distance: 3.5, speed: 0 },
        { distance: 3, speed: 0 },
      ],
      15,
      closedAt(5),
    );
    expect(at(state, 0).distance).toBeCloseTo(5, 6);
    expect(at(state, 1).distance).toBeCloseTo(5 - SPACING, 6);
    expect(at(state, 2).distance).toBeCloseTo(5 - 2 * SPACING, 6);
  });

  it('the queue moves off once the line opens', () => {
    const queue = run(createCars(40, 3).map((_, k) => ({ distance: 5 - k * SPACING, speed: 0 })), 1, closedAt(5));
    const one = stepCars(queue, FRAME, [{ at: 5, closed: false }], 100);
    expect(at(one, 0).speed).toBeGreaterThan(0);
    let state = one;
    for (let i = 0; i < 10; i += 1) state = stepCars(state, FRAME, [{ at: 5, closed: false }], 100);
    expect(at(state, 1).speed).toBeGreaterThan(0);
    expect(at(state, 1).distance).toBeGreaterThan(5 - SPACING);
  });

  it('re-enters behind the others once its tail has left the far end', () => {
    const stays = stepCars([{ distance: 17.2, speed: 0.5 }, { distance: 10, speed: 0 }], 0, [], 17);
    expect(at(stays, 0).distance).toBe(17.2);
    const still = stepCars([{ distance: 17.2, speed: 0.5 }], FRAME, [], 17);
    expect(at(still, 0).distance).toBeGreaterThan(17);
    const gone = stepCars([{ distance: 17.31, speed: 0.5 }, { distance: 9, speed: 0 }], 1e-9, [], 17);
    expect(at(gone, 1).distance).toBeLessThanOrEqual(0);
    const withLast = stepCars([{ distance: 17.31, speed: 0.5 }, { distance: 0.1, speed: 0 }], 1e-9, [], 17);
    expect(at(withLast, 1).distance).toBeCloseTo(0.1 - SPACING, 6);
    expect(at(withLast, 1).speed).toBeGreaterThan(0.49);
    expect(at(withLast, 0).distance).toBeCloseTo(0.1, 6);
  });

  it('keeps each car\'s id through the wrap, so its body and colour go with it', () => {
    const start = createCars(17, 3).map((car, k) => (k === 0 ? { ...car, distance: 17.31, speed: 0.5 } : car));
    const next = stepCars(start, 1e-9, [], 17);
    expect(next.map((car) => car.id)).toEqual([1, 2, 0]);
    const path = buildRoadPath(sampleLayout);
    if (!path) throw new Error('sample has a road');
    expect(carPoses(path, next).map((pose) => pose.id)).toEqual([1, 2, 0]);
  });

  it('counts a huge frame gap as a quarter of a second', () => {
    const from: CarsState = [{ distance: 1, speed: 0.3 }];
    expect(stepCars(from, 5, [], 100)).toEqual(stepCars(from, MAX_STEP_SECONDS, [], 100));
  });

  it('ignores a negative dt', () => {
    const from: CarsState = [{ distance: 1, speed: 0.3 }];
    expect(stepCars(from, -1, [], 100)).toEqual(from);
  });

  it('ignores a dt that is not a number', () => {
    const from: CarsState = [{ distance: 1, speed: 0.3 }];
    expect(stepCars(from, Number.NaN, [], 100)).toEqual(from);
  });

  it('does not re-enter while the tail is still on the road', () => {
    const next = stepCars([{ distance: 17.2, speed: 0.5 }], FRAME, [], 17);
    expect(at(next, 0).distance).toBeGreaterThan(17.2);
  });

  it('a car that is still driving never stops short with the road open', () => {
    const state = run([{ distance: 1, speed: 0 }], 2, closedAt(50).map((l) => ({ ...l, closed: false })));
    expect(at(state, 0).speed).toBeCloseTo(CAR_SPEED, 9);
  });

  it('keeps the cars sorted, furthest first, and gives the same answer twice', () => {
    let state = createCars(5, 3);
    for (let i = 0; i < 400; i += 1) {
      const again = stepCars(state, FRAME, closedAt(2), 5);
      expect(again).toEqual(stepCars(state, FRAME, closedAt(2), 5));
      state = again;
      const d = state.map((c) => c.distance);
      expect(d).toEqual([...d].sort((a, b) => b - a));
    }
  });
});

describe('stopLines', () => {
  it('sits either side of the crossing centre', () => {
    const path = buildRoadPath(sampleLayout) as RoadPath;
    const i = path.pieceIds.indexOf('r-south-8');
    const centre = (path.starts[i] as number) + 0.5;
    const lines = stopLines(path, 'r-south-8');
    expect(lines?.forward).toBeCloseTo(centre - 0.6, 9);
    expect(lines?.reverse).toBeCloseTo(centre + 0.6, 9);
    expect(stopLines(path, 'nope')).toBeUndefined();
  });
});

describe('crossingClosed', () => {
  it('is closed whenever the lamps run or the arm is not fully up', () => {
    expect(crossingClosed({ barrier: 1, warning: null })).toBe(false);
    expect(crossingClosed({ barrier: 1, warning: 0.3 })).toBe(true);
    expect(crossingClosed({ barrier: 0, warning: 2 })).toBe(true);
    expect(crossingClosed({ barrier: 0.5, warning: 4 })).toBe(true);
  });
});

describe('crossingStops', () => {
  it('reads the live state of the crossing entry, not a copy taken at build time', () => {
    const entry: { state: CrossingState } = { state: createCrossingState() };
    const entries = [{ at: 4, crossing: entry }];
    expect(crossingStops(entries)).toEqual([{ at: 4, closed: false }]);
    // The loop replaces the state each frame, as app.ts does.
    entry.state = stepCrossing(entry.state, true, 0.1);
    expect(crossingStops(entries)).toEqual([{ at: 4, closed: true }]);
    entry.state = { barrier: 1, warning: null };
    expect(crossingStops(entries)).toEqual([{ at: 4, closed: false }]);
  });
});

describe('carPoses', () => {
  it('centres the car behind its nose and in its lane', () => {
    const path: RoadPath = {
      length: 10,
      pieceIds: [],
      starts: [],
      poseAt: (d, lane = 0) => ({ point: { x: d, z: -lane }, tangent: { x: 1, z: 0 }, heading: 0 }),
    };
    const [pose] = carPoses(path, [{ distance: 5, speed: 0 }]);
    expect(pose?.position.x).toBeCloseTo(5 - CAR_LENGTH / 2, 9);
    expect(pose?.position.z).toBeCloseTo(-LANE_OFFSET, 9);
    expect(pose?.yaw).toBe(0);
  });
});

const mirrored = (L: number, d: number): number => L - d;

describe('reverse traffic', () => {
  const path = buildRoadPath(sampleLayout);
  if (!path) throw new Error('no road path');
  const L = path.length;
  const stop = stopLines(path, 'r-south-8');
  if (!stop) throw new Error('no stop lines');
  const a = L - stop.reverse;
  const entry = (state: CrossingState): TrafficCrossing & { crossing: { state: CrossingState } } => ({
    stop,
    crossing: { state },
  });
  const closedState: CrossingState = { barrier: 0, warning: 2 };
  const reverseRun = (cars: CarsState, seconds: number, stops: readonly StopLine[]): CarsState =>
    run(cars, seconds, stops, L);

  it('reverse streams get their own ids, never shared with the forward one', () => {
    const t = createTraffic(17, 3);
    expect(t.forward).toEqual(createCars(17, 3));
    expect(t.reverse.map((c) => c.distance)).toEqual([17 - 17 / 6, 17 - 51 / 6, 17 - 85 / 6]);
    expect(t.reverse.every((c) => c.speed === 0)).toBe(true);
    expect(t.reverse.map((c) => c.id)).toEqual([3, 4, 5]);
    expect(new Set([...t.forward, ...t.reverse].map((c) => c.id)).size).toBe(6);
    expect(createCars(17, 3, 10).map((c) => c.id)).toEqual([10, 11, 12]);
    expect(createCars(17, 3).map((c) => c.id)).toEqual([0, 1, 2]);
  });

  it('reverse cars drive against route order in the opposite lane facing the other way', () => {
    const traffic = { forward: [], reverse: [{ distance: 3, speed: 0, id: 3 }] };
    const [pose] = trafficPoses(path, traffic);
    if (!pose) throw new Error('no pose');
    expect(pose.distance).toBeCloseTo(L - 3 + CAR_LENGTH / 2, 9);
    const centre = path.poseAt(pose.distance);
    const dx = pose.position.x - centre.point.x;
    const dz = pose.position.z - centre.point.z;
    expect(Math.hypot(dx, dz)).toBeCloseTo(LANE_OFFSET, 6);
    expect(centre.tangent.z * dx - centre.tangent.x * dz).toBeLessThan(0);
    expect(Math.cos(pose.yaw - centre.heading)).toBeCloseTo(-1, 9);
    const next = stepTraffic(traffic, 1, { forward: [], reverse: [] }, L);
    expect(next.reverse[0]?.distance).toBeGreaterThan(3);
    const [after] = trafficPoses(path, next);
    expect(after?.distance).toBeLessThan(pose.distance);
  });

  it('a reverse car stops with its nose on the reverse stop line and never passes it', () => {
    const e = entry(closedState);
    expect(trafficStops([e], L).reverse).toEqual([{ at: a, closed: true }]);
    let cars: CarsState = [{ distance: a - 2, speed: CAR_SPEED, id: 3 }];
    const stops = trafficStops([e], L).reverse;
    for (let i = 0; i < 300; i += 1) {
      cars = stepCars(cars, FRAME, stops, L);
      expect(at(cars, 0).distance).toBeLessThanOrEqual(a + 1e-9);
    }
    expect(at(cars, 0).distance).toBeCloseTo(a, 6);
    expect(at(cars, 0).speed).toBe(0);
    const [pose] = trafficPoses(path, { forward: [], reverse: cars });
    expect(pose?.distance).toBeCloseTo(stop.reverse + CAR_LENGTH / 2, 6);
    expect(mirrored(L, stop.reverse)).toBeCloseTo(a, 9);
  });

  it('reverse cars queue nose to tail behind each other at a closed crossing', () => {
    const stops = trafficStops([entry(closedState)], L).reverse;
    let cars: CarsState = [
      { distance: a - 1, speed: 0, id: 3 },
      { distance: a - 1.5, speed: 0, id: 4 },
      { distance: a - 2, speed: 0, id: 5 },
    ];
    for (let i = 0; i < 600; i += 1) {
      cars = stepCars(cars, FRAME, stops, L);
      for (let k = 1; k < cars.length; k += 1) {
        expect(at(cars, k - 1).distance - at(cars, k).distance).toBeGreaterThanOrEqual(SPACING - 1e-6);
      }
    }
    expect(cars.map((c) => c.distance)).toEqual([
      expect.closeTo(a, 6),
      expect.closeTo(a - SPACING, 6),
      expect.closeTo(a - 2 * SPACING, 6),
    ]);
  });

  it('a reverse car past the reverse line keeps going', () => {
    const stops = trafficStops([entry(closedState)], L).reverse;
    const next = reverseRun([{ distance: a + 0.01, speed: 0.5, id: 3 }], FRAME, stops);
    expect(at(next, 0).speed).toBeGreaterThan(0);
    expect(at(next, 0).distance).toBeGreaterThan(a + 0.01);
  });

  it('a reverse car wraps from the near end back beyond the far end', () => {
    const none = { forward: [], reverse: [] };
    const wrapped = stepTraffic({ forward: [], reverse: [{ distance: 17 + 0.31, speed: 0.8, id: 3 }] }, FRAME, none, 17);
    expect(at(wrapped.reverse, 0).distance).toBeLessThanOrEqual(0);
    expect(at(wrapped.reverse, 0).id).toBe(3);
    expect(at(wrapped.reverse, 0).speed).toBeGreaterThan(0);
    const kept = stepTraffic({ forward: [], reverse: [{ distance: 17 + 0.2, speed: 0.8, id: 3 }] }, FRAME, none, 17);
    expect(at(kept.reverse, 0).distance).toBeGreaterThan(17);
  });

  it('the reverse stream opens with the barriers', () => {
    const e = entry(closedState);
    let cars: CarsState = [{ distance: a, speed: 0, id: 3 }];
    cars = stepCars(cars, FRAME, trafficStops([e], L).reverse, L);
    expect(at(cars, 0).speed).toBe(0);
    e.crossing.state = { barrier: 1, warning: null };
    cars = stepCars(cars, FRAME, trafficStops([e], L).reverse, L);
    expect(at(cars, 0).speed).toBeGreaterThan(0);
  });

  it('forward cars are unchanged by the reverse stream', () => {
    const s = closedAt(5);
    const t = stepTraffic(createTraffic(17), FRAME, { forward: s, reverse: [] }, 17);
    expect(t.forward).toEqual(stepCars(createCars(17), FRAME, s, 17));
    const forward = createCars(L);
    expect(trafficPoses(path, { forward, reverse: [] })).toEqual(carPoses(path, forward));
  });

  it('stepTraffic is deterministic', () => {
    const stops = { forward: closedAt(5), reverse: closedAt(9) };
    expect(stepTraffic(createTraffic(17), FRAME, stops, 17)).toEqual(stepTraffic(createTraffic(17), FRAME, stops, 17));
  });
});

describe('car poses on a road hump', () => {
  const path = (): RoadPath => {
    const built = buildRoadPath(roadHumpLayout());
    if (!built) throw new Error('expected a road');
    return built;
  };
  const traffic = (distances: number[]): Traffic => ({
    forward: distances.map((distance, id) => ({ distance, speed: 0, id })),
    reverse: distances.map((distance, id) => ({ distance, speed: 0, id: id + distances.length })),
  });

  it('copies the drive pose height and pitch for the forward stream', () => {
    const road = path();
    // The car's centre is half a car behind its nose.
    const [pose] = carPoses(road, traffic([3.5 + CAR_LENGTH / 2]).forward);
    expect(pose?.y).toBeCloseTo(0.025, 12);
    expect(pose?.pitch).toBeCloseTo(Math.atan(0.05), 12);
  });

  it('negates the pitch of the reverse stream at the same place, keeps the height, and is flat on flat road', () => {
    const road = path();
    for (const centre of [3.5, 6.5, 4.5, 0.5]) {
      const nose = road.length - centre + CAR_LENGTH / 2;
      const poses = trafficPoses(road, traffic([nose]));
      const back = poses[1];
      const drive = road.poseAt(centre, -LANE_OFFSET);
      expect(back?.y).toBeCloseTo(drive.y ?? 0, 12);
      expect(back?.pitch).toBeCloseTo(-(drive.pitch ?? 0), 12);
      if (centre === 0.5) {
        expect(back?.y).toBe(0);
        expect(Object.is(back?.pitch, 0)).toBe(true);
      } else if (centre !== 4.5) expect(back?.pitch).not.toBe(0);
    }
  });
});
