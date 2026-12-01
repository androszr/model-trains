import { describe, expect, it } from 'vitest';
import { CAR_SPEED, type Car, type CarsState, type StopLine } from '../track/cars';
import { MAX_STEP_SECONDS } from '../track/motion';
import {
  carPitch,
  type CarSoundState,
  createCarSounds,
  HONK_MIN_WAIT,
  honkDelay,
  isWaiting,
  QUEUE_REACH,
  stepCarSounds,
} from './cars';

const FRAME = 1 / 60;
const closed: StopLine[] = [{ at: 5, closed: true }];
const waiting = (id?: number): CarsState => [id === undefined ? { distance: 4.6, speed: 0 } : { distance: 4.6, speed: 0, id }];
const first = <T>(items: readonly T[]): T => {
  const item = items[0];
  if (item === undefined) throw new Error('empty');
  return item;
};
const earnsToot = (): number => {
  for (let id = 0; id < 50; id += 1) if (honkDelay(id, 0) !== null) return id;
  throw new Error('no id earns a toot');
};
const silent = (): number => {
  for (let id = 0; id < 50; id += 1) if (honkDelay(id, 0) === null) return id;
  throw new Error('every id earns a toot');
};

function run(id: number, frames: number, cars: CarsState = waiting(id), stops = closed): { honks: number[]; state: CarSoundState } {
  let state = createCarSounds();
  const honks: number[] = [];
  for (let i = 0; i < frames; i += 1) {
    const step = stepCarSounds(state, { dt: FRAME, cars, stops });
    state = step.state;
    if (first(step.cues).honk) honks.push(i);
  }
  return { honks, state };
}

const hum = (speed: number): number => first(stepCarSounds(createCarSounds(), { dt: FRAME, cars: [{ distance: 1, speed }], stops: [] }).cues).hum;

describe('stepCarSounds hum', () => {
  it('has a hum level of 0 for a stopped car', () => {
    expect(hum(0)).toBe(0);
  });
  it('has a hum level that rises with speed', () => {
    expect(hum(CAR_SPEED / 2)).toBeCloseTo(0.5);
    expect(hum(0.1)).toBeGreaterThan(0);
  });
  it('reaches a full hum at cruising speed and clamps above it', () => {
    expect(hum(CAR_SPEED)).toBe(1);
    expect(hum(CAR_SPEED * 3)).toBe(1);
  });
  it('still reports the hum on a 0-dt frame and for a non-finite speed', () => {
    const cars: CarsState = [{ distance: 1, speed: CAR_SPEED }];
    expect(first(stepCarSounds(createCarSounds(), { dt: 0, cars, stops: [] }).cues).hum).toBe(1);
    expect(hum(Number.NaN)).toBe(0);
  });
});

describe('car pitch', () => {
  it('is in [0, 1), stable per id and different between cars', () => {
    expect(carPitch(0)).toBeGreaterThanOrEqual(0);
    expect(carPitch(0)).toBeLessThan(1);
    expect(carPitch(0)).toBe(carPitch(0));
    expect(carPitch(0)).not.toBe(carPitch(1));
  });
});

describe('isWaiting', () => {
  const car: Car = { distance: 4.6, speed: 0 };
  it('is true for a stopped car just short of a closed line', () => {
    expect(isWaiting(car, closed)).toBe(true);
  });
  it('is false for an open stop, a moving car, a far line and a line behind', () => {
    expect(isWaiting(car, [{ at: 5, closed: false }])).toBe(false);
    expect(isWaiting({ ...car, speed: 0.1 }, closed)).toBe(false);
    expect(isWaiting(car, [{ at: car.distance + QUEUE_REACH + 0.1, closed: true }])).toBe(false);
    expect(isWaiting(car, [{ at: 4, closed: true }])).toBe(false);
  });
});

describe('stepCarSounds waits', () => {
  it('counts the wait by dt per frame', () => {
    const { state } = run(0, 60);
    expect(state.waits[0]?.waited).toBeCloseTo(1);
  });
  it('counts a long frame as MAX_STEP_SECONDS', () => {
    const step = stepCarSounds(createCarSounds(), { dt: 5, cars: waiting(0), stops: closed });
    expect(step.state.waits[0]?.waited).toBe(MAX_STEP_SECONDS);
  });
  it('counts nothing and does not honk for NaN or negative dt', () => {
    for (const dt of [Number.NaN, -1]) {
      const step = stepCarSounds(createCarSounds(), { dt, cars: waiting(0), stops: closed });
      expect(step.state.waits[0]?.waited).toBe(0);
      expect(first(step.cues).honk).toBe(false);
    }
  });
  it('does not count a stop for any other reason', () => {
    const { state } = run(0, 60, waiting(0), [{ at: 5, closed: false }]);
    expect(state.waits[0]?.waited).toBe(0);
  });
  it('honks exactly once per wait, never before HONK_MIN_WAIT, and never again', () => {
    const id = earnsToot();
    const { honks } = run(id, 1200);
    expect(honks).toHaveLength(1);
    expect((first(honks) + 1) * FRAME).toBeGreaterThanOrEqual(HONK_MIN_WAIT);
    expect(first(honks) * FRAME).toBeLessThan((honkDelay(id, 0) ?? 0) + FRAME);
  });
  it('never honks in a wait whose honkDelay is null', () => {
    expect(run(silent(), 1200).honks).toHaveLength(0);
  });
  it('never honks when the stop is open', () => {
    expect(run(earnsToot(), 1200, waiting(earnsToot()), [{ at: 5, closed: false }]).honks).toHaveLength(0);
  });
  it('never honks before HONK_MIN_WAIT for any id', () => {
    for (let id = 0; id < 20; id += 1) expect(honkDelay(id, 0) ?? HONK_MIN_WAIT).toBeGreaterThanOrEqual(HONK_MIN_WAIT);
  });
  it('resets the wait once the car moves and uses the next wait index', () => {
    const id = earnsToot();
    let state = run(id, 400).state;
    expect(state.waits[id]?.honked).toBe(true);
    state = stepCarSounds(state, { dt: FRAME, cars: [{ distance: 4.6, speed: 0.3, id }], stops: closed }).state;
    expect(state.waits[id]).toEqual({ waited: 0, waits: 1, honked: false });
  });
  it('uses the index for a car with no id', () => {
    const step = stepCarSounds(createCarSounds(), { dt: FRAME, cars: waiting(), stops: closed });
    expect(first(step.cues).id).toBe(0);
    expect(step.state.waits[0]?.waited).toBeCloseTo(FRAME);
  });
  it('gives the same honks over the same frames and mutates nothing', () => {
    const id = earnsToot();
    expect(run(id, 600)).toEqual(run(id, 600));
    const state = createCarSounds();
    const cars = waiting(id);
    const frozen = JSON.stringify([state, cars]);
    stepCarSounds(state, { dt: FRAME, cars, stops: closed });
    expect(JSON.stringify([state, cars])).toBe(frozen);
  });
});
