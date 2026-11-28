import { describe, expect, it } from 'vitest';
import {
  effectiveAcceleration,
  LOCOMOTIVE_MASS,
  loadedConfig,
  MIN_RATE,
  trainMass,
  travelGradient,
  WAGON_MASS,
  type TrainLoad,
} from './load';
import { MAX_WAGON_COUNT } from '../track/wagons';
import { createThrottle, notchUp, stepThrottle, stop, type ThrottleConfig, type ThrottleState } from './throttle';

const BASE: ThrottleConfig = { notchCount: 5, topSpeed: 2, acceleration: 0.8, braking: 1.2 };
const level = (wagonCount: number): TrainLoad => ({ wagonCount, gradient: 0 });

describe('trainMass', () => {
  it('is the engine alone with no wagons', () => {
    expect(trainMass({ wagonCount: 0, gradient: 0 })).toBe(LOCOMOTIVE_MASS);
  });
  it('adds a quarter of the engine per wagon', () => {
    expect(trainMass(level(3))).toBe(LOCOMOTIVE_MASS + 3 * WAGON_MASS);
  });
  it('treats a negative or non-finite count as no wagons', () => {
    expect(trainMass(level(-2))).toBe(LOCOMOTIVE_MASS);
    expect(trainMass(level(NaN))).toBe(LOCOMOTIVE_MASS);
  });
});

describe('loadedConfig', () => {
  it('leaves the rates alone with no wagons on level track, as a new object', () => {
    const out = loadedConfig(BASE, level(0));
    expect(out).toEqual(BASE);
    expect(out).not.toBe(BASE);
  });
  it('heavier trains lower both rates, each extra wagon strictly', () => {
    let prev = BASE;
    for (const n of [1, 2, 3]) {
      const c = loadedConfig(BASE, level(n));
      expect(c.acceleration).toBeLessThan(prev.acceleration);
      expect(c.braking).toBeLessThan(prev.braking);
      expect(c.acceleration).toBeGreaterThan(MIN_RATE);
      expect(c.braking).toBeGreaterThan(MIN_RATE);
      prev = c;
    }
  });
  it('uphill lowers acceleration and raises braking', () => {
    const flat = loadedConfig(BASE, level(3));
    const up = loadedConfig(BASE, { wagonCount: 3, gradient: 0.05 });
    expect(up.acceleration).toBeLessThan(flat.acceleration);
    expect(up.braking).toBeGreaterThan(flat.braking);
  });
  it('downhill raises acceleration and lowers braking', () => {
    const flat = loadedConfig(BASE, level(3));
    const down = loadedConfig(BASE, { wagonCount: 3, gradient: -0.05 });
    expect(down.acceleration).toBeGreaterThan(flat.acceleration);
    expect(down.braking).toBeLessThan(flat.braking);
  });
  it('never drops acceleration below the floor on a very steep uphill', () => {
    expect(loadedConfig(BASE, { wagonCount: 3, gradient: 1 }).acceleration).toBe(MIN_RATE);
    expect(effectiveAcceleration(BASE, { wagonCount: 3, gradient: 1 })).toBe(MIN_RATE);
  });
  it('never drops braking below the floor on a very steep downhill', () => {
    expect(loadedConfig(BASE, { wagonCount: 3, gradient: -1 }).braking).toBe(MIN_RATE);
  });
  it('treats a NaN gradient as level', () => {
    expect(loadedConfig(BASE, { wagonCount: 3, gradient: NaN })).toEqual(loadedConfig(BASE, level(3)));
  });
  it('does not mutate its inputs', () => {
    const config = Object.freeze({ ...BASE });
    const load = Object.freeze({ wagonCount: 3, gradient: 0.05 });
    loadedConfig(config, load);
    expect(config).toEqual(BASE);
    expect(load).toEqual({ wagonCount: 3, gradient: 0.05 });
  });
});

describe('travelGradient', () => {
  it('keeps the slope going forward and flips it in reverse', () => {
    expect(travelGradient(0.05, 'forward')).toBe(0.05);
    expect(travelGradient(0.05, 'reverse')).toBe(-0.05);
  });
  it('returns a plain 0 for a zero slope in reverse, never -0', () => {
    expect(travelGradient(0, 'reverse')).toBe(0);
  });
  it('returns 0 for a non-finite slope', () => {
    expect(travelGradient(NaN, 'forward')).toBe(0);
  });
});

function framesUntil(start: ThrottleState, load: TrainLoad, done: (s: ThrottleState) => boolean): [number, ThrottleState] {
  const config = loadedConfig(BASE, load);
  let s = start;
  let frames = 0;
  while (!done(s) && frames < 10000) {
    s = stepThrottle(s, 1 / 60, config);
    frames++;
  }
  return [frames, s];
}

function fullThrottle(): ThrottleState {
  let s = createThrottle();
  for (let i = 0; i < 5; i++) s = notchUp(s, BASE);
  return s;
}

function framesToTop(load: TrainLoad): [number, ThrottleState] {
  return framesUntil(fullThrottle(), load, (s) => s.speed === BASE.topSpeed);
}

function framesToStop(load: TrainLoad): [number, ThrottleState] {
  const [, atTop] = framesToTop(load);
  return framesUntil(stop(atTop), load, (s) => s.speed === 0);
}

describe('driven through the throttle', () => {
  it('a heavier train takes longer to reach top speed, landing exactly on it', () => {
    const [light, lightEnd] = framesToTop(level(0));
    const [heavy, heavyEnd] = framesToTop(level(3));
    expect(heavy).toBeGreaterThan(light);
    expect(lightEnd.speed).toBe(BASE.topSpeed);
    expect(heavyEnd.speed).toBe(BASE.topSpeed);
  });
  it('a heavier train takes longer to stop, landing exactly on zero', () => {
    const [light, lightEnd] = framesToStop(level(0));
    const [heavy, heavyEnd] = framesToStop(level(3));
    expect(heavy).toBeGreaterThan(light);
    expect(lightEnd.speed).toBe(0);
    expect(heavyEnd.speed).toBe(0);
  });
  it('an uphill train sets off more slowly and stops sooner than a flat one', () => {
    const up: TrainLoad = { wagonCount: 3, gradient: 0.05 };
    expect(framesToTop(up)[0]).toBeGreaterThan(framesToTop(level(3))[0]);
    expect(framesToStop(up)[0]).toBeLessThan(framesToStop(level(3))[0]);
  });
  it('a downhill train takes longer to stop than a flat one', () => {
    expect(framesToStop({ wagonCount: 3, gradient: -0.05 })[0]).toBeGreaterThan(framesToStop(level(3))[0]);
  });
  it('three wagons on the level match the worked numbers', () => {
    expect(Math.abs(framesToTop(level(3))[0] - Math.ceil(4.375 * 60))).toBeLessThanOrEqual(3);
    expect(Math.abs(framesToStop(level(3))[0] - Math.ceil(2.916 * 60))).toBeLessThanOrEqual(3);
  });
});

describe('the longest train', () => {
  it('eight wagons weigh 3 and give the slow rates (success criterion)', () => {
    const load = level(MAX_WAGON_COUNT);
    expect(trainMass(load)).toBeCloseTo(3, 9);
    const config = loadedConfig(BASE, load);
    expect(config.acceleration).toBeCloseTo(0.8 / 3, 4);
    expect(config.braking).toBeCloseTo(0.4, 9);
  });
  it('eight wagons take clearly longer than none to reach top speed and to stop (success criterion)', () => {
    const aloneTop = framesToTop(level(0))[0] / 60;
    const fullTop = framesToTop(level(MAX_WAGON_COUNT))[0] / 60;
    expect(aloneTop).toBeLessThanOrEqual(2.6);
    expect(fullTop).toBeGreaterThanOrEqual(7.4);
    const aloneStop = framesToStop(level(0))[0] / 60;
    const fullStop = framesToStop(level(MAX_WAGON_COUNT))[0] / 60;
    expect(aloneStop).toBeLessThanOrEqual(1.8);
    expect(fullStop).toBeGreaterThanOrEqual(4.9);
  });
});
