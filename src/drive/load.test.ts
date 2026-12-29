import { describe, expect, it } from 'vitest';
import {
  effectiveAcceleration,
  effectiveBraking,
  gradeSpeedFactor,
  LOCOMOTIVE_MASS,
  loadedConfig,
  MAX_SPEED_FACTOR,
  MIN_BRAKING,
  MIN_RATE,
  MIN_SPEED_FACTOR,
  trainMass,
  travelGradient,
  WAGON_MASS,
  WAGON_MASS_BY_KIND,
  wagonMass,
  type TrainLoad,
} from './load';
import { consistKinds, MAX_WAGON_COUNT, type WagonKind } from '../track/wagons';
import { createThrottle, notchUp, stepThrottle, stop, type ThrottleConfig, type ThrottleState } from './throttle';

const BASE: ThrottleConfig = { notchCount: 5, topSpeed: 2, acceleration: 0.8, braking: 1.2 };
const level = (wagonCount: number): TrainLoad => ({ wagonCount, gradient: 0 });
const goods = (gradient = 0): TrainLoad => ({ wagonCount: 3, kinds: ['coal', 'tanker', 'brake'], gradient });
const single = (kind: WagonKind): TrainLoad => ({ wagonCount: 1, kinds: [kind], gradient: 0 });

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
    expect(loadedConfig(BASE, { wagonCount: 3, gradient: -1 }).braking).toBe(MIN_BRAKING);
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

// These eight-wagon cases describe eight open (kind-less) wagons; the goods train the game sends is pinned below.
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

describe('wagon mass by kind', () => {
  it('orders the kinds coal > tanker > brake > open, all finite and positive', () => {
    const m = WAGON_MASS_BY_KIND;
    expect(m.open).toBe(WAGON_MASS);
    expect(m.coal).toBeGreaterThan(m.tanker);
    expect(m.tanker).toBeGreaterThan(m.brake);
    expect(m.brake).toBeGreaterThan(m.open);
    for (const v of Object.values(m)) expect(Number.isFinite(v) && v > 0).toBe(true);
  });
  it('looks a kind up, and weighs unknown, missing or prototype names as open', () => {
    expect(wagonMass('coal')).toBe(0.55);
    expect(wagonMass('open')).toBe(WAGON_MASS);
    expect(wagonMass(undefined)).toBe(WAGON_MASS);
    expect(wagonMass('hopper' as never)).toBe(WAGON_MASS);
    expect(wagonMass('toString')).toBe(WAGON_MASS);
  });
  it('sums the goods consist to 2.25 and open kinds to the kind-less mass', () => {
    expect(trainMass(goods())).toBeCloseTo(2.25, 12);
    expect(trainMass({ wagonCount: 3, kinds: ['open', 'open', 'open'], gradient: 0 })).toBe(trainMass(level(3)));
    expect(trainMass(level(3))).toBe(LOCOMOTIVE_MASS + 3 * WAGON_MASS);
  });
  it('lets the count win over the list', () => {
    expect(trainMass({ wagonCount: 3, kinds: ['coal'], gradient: 0 })).toBeCloseTo(1 + 0.55 + 0.25 + 0.25, 12);
    expect(trainMass({ wagonCount: 1, kinds: ['coal', 'tanker', 'brake'], gradient: 0 })).toBeCloseTo(1.55, 12);
    expect(trainMass({ wagonCount: 0, kinds: ['coal'], gradient: 0 })).toBe(LOCOMOTIVE_MASS);
  });
  it('the goods consist is slower than open wagons and does not mutate a frozen load', () => {
    const frozen: TrainLoad = Object.freeze({ wagonCount: 3, kinds: Object.freeze(['coal', 'tanker', 'brake'] as WagonKind[]), gradient: 0 });
    const heavy = loadedConfig(BASE, frozen);
    const open = loadedConfig(BASE, level(3));
    expect(heavy.acceleration).toBeLessThan(open.acceleration);
    expect(heavy.braking).toBeLessThan(open.braking);
  });
});

describe('driven through the throttle, by kind', () => {
  it('one coal wagon is slower to top speed and to stop than one open wagon (success criterion)', () => {
    expect(framesToTop(single('coal'))[0]).toBeGreaterThan(framesToTop(single('open'))[0]);
    expect(framesToStop(single('coal'))[0]).toBeGreaterThan(framesToStop(single('open'))[0]);
  });
  it('a tanker sits between coal and open; a brake van between open and tanker', () => {
    for (const f of [framesToTop, framesToStop]) {
      const open = f(single('open'))[0];
      const coal = f(single('coal'))[0];
      const tanker = f(single('tanker'))[0];
      const brake = f(single('brake'))[0];
      expect(tanker).toBeGreaterThan(open);
      expect(tanker).toBeLessThan(coal);
      expect(brake).toBeGreaterThan(open);
      expect(brake).toBeLessThan(tanker);
    }
  });
  it('the goods consist is slower than three open wagons and lands exactly on top speed and zero', () => {
    const [top, topEnd] = framesToTop(goods());
    const [stopFrames, stopEnd] = framesToStop(goods());
    expect(top).toBeGreaterThan(framesToTop(level(3))[0]);
    expect(stopFrames).toBeGreaterThan(framesToStop(level(3))[0]);
    expect(topEnd.speed).toBe(BASE.topSpeed);
    expect(stopEnd.speed).toBe(0);
  });
  it('the goods consist matches the worked numbers (5.6 s up, 3.75 s down)', () => {
    expect(Math.abs(framesToTop(goods())[0] - Math.ceil(5.625 * 60))).toBeLessThanOrEqual(3);
    expect(Math.abs(framesToStop(goods())[0] - Math.ceil(3.75 * 60))).toBeLessThanOrEqual(3);
  });
});

describe('the longest goods train, as the game sends it', () => {
  const longest: TrainLoad = { wagonCount: MAX_WAGON_COUNT, kinds: consistKinds(MAX_WAGON_COUNT), gradient: 0 };
  it('weighs 4.25', () => {
    expect(trainMass(longest)).toBeCloseTo(4.25, 12);
  });
  it('takes about 10.6 s to top speed and 7.1 s to stop, still within a handful of seconds', () => {
    expect(Math.abs(framesToTop(longest)[0] - Math.ceil((BASE.topSpeed / (BASE.acceleration / 4.25)) * 60))).toBeLessThanOrEqual(3);
    expect(Math.abs(framesToStop(longest)[0] - Math.ceil((BASE.topSpeed / (BASE.braking / 4.25)) * 60))).toBeLessThanOrEqual(3);
    expect(framesToTop(longest)[0]).toBeGreaterThan(framesToTop(level(MAX_WAGON_COUNT))[0]);
  });
});

describe('gradeSpeedFactor', () => {
  it('is 0.8 on a 1-in-20 climb and 1.2 on the same descent', () => {
    expect(gradeSpeedFactor(0.05)).toBeCloseTo(0.8, 12);
    expect(gradeSpeedFactor(-0.05)).toBe(MAX_SPEED_FACTOR);
    expect(gradeSpeedFactor(0)).toBe(1);
  });
  it('clamps on a very steep slope', () => {
    expect(gradeSpeedFactor(1)).toBe(MIN_SPEED_FACTOR);
    expect(gradeSpeedFactor(-1)).toBe(MAX_SPEED_FACTOR);
  });
  it('reads a non-finite gradient as level', () => {
    expect(gradeSpeedFactor(NaN)).toBe(1);
    expect(gradeSpeedFactor(Infinity)).toBe(1);
  });
});

describe('a slope scales the notch speed', () => {
  it('scales topSpeed with the gradient and leaves it at 2 on the flat', () => {
    expect(loadedConfig(BASE, level(3)).topSpeed).toBe(2);
    expect(loadedConfig(BASE, { wagonCount: 3, gradient: 0.05 }).topSpeed).toBeCloseTo(1.6, 12);
    expect(loadedConfig(BASE, { wagonCount: 3, gradient: -0.05 }).topSpeed).toBeCloseTo(2.4, 12);
  });
  it('never lets braking fall below MIN_BRAKING, whatever the load and slope', () => {
    for (const gradient of [-1, -0.1, -0.05, 0, 0.05]) {
      for (const count of [0, 3, MAX_WAGON_COUNT]) {
        expect(effectiveBraking(BASE, { wagonCount: count, kinds: consistKinds(count), gradient })).toBeGreaterThanOrEqual(MIN_BRAKING);
      }
    }
  });
  it('keeps the level-track braking of the heaviest train above the floor', () => {
    expect(effectiveBraking(BASE, { wagonCount: MAX_WAGON_COUNT, kinds: consistKinds(MAX_WAGON_COUNT), gradient: 0 })).toBeCloseTo(0.2824, 4);
  });
  it('keeps a stopped throttle stopped on a grade, up or down', () => {
    for (const gradient of [0.05, -0.05]) {
      let state: ThrottleState = createThrottle();
      const config = loadedConfig(BASE, { wagonCount: 3, kinds: consistKinds(3), gradient });
      for (let i = 0; i < 600; i += 1) state = stepThrottle(state, 1 / 60, config);
      expect(state.speed).toBe(0);
    }
  });
});
