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
  stepCars,
  type StopLine,
  stopLines,
} from './cars';
import { type CrossingState, createCrossingState, stepCrossing } from './crossings';
import { LANE_OFFSET } from './constants';
import { MAX_STEP_SECONDS } from './motion';
import { buildRoadPath, type RoadPath } from './roadPath';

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
