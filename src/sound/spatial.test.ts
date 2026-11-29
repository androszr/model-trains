import { describe, expect, it } from 'vitest';
import {
  DISTANCE_FLOOR,
  distanceGain,
  OFFSCREEN_FADE,
  OFFSCREEN_GAIN,
  offscreenFactor,
  type SoundPlacementInput,
  soundPlacement,
} from './spatial';

const TAN = Math.tan((45 * Math.PI) / 360);
const BASE: SoundPlacementInput = { x: 0, y: 0, z: -10, tanHalfFov: TAN, aspect: 1.5, closest: 2, farthest: 40 };

/** An x that lands the engine at screen position sx when z = -10. */
const xFor = (sx: number): number => sx * 10 * TAN * 1.5;

describe('soundPlacement pan', () => {
  it('centres an engine dead ahead', () => {
    expect(soundPlacement(BASE).pan).toBe(0);
  });
  it('leans left for x < 0 and right for x > 0', () => {
    expect(soundPlacement({ ...BASE, x: -1 }).pan).toBeLessThan(0);
    expect(soundPlacement({ ...BASE, x: 1 }).pan).toBeGreaterThan(0);
  });
  it('follows the screen position just inside the edge', () => {
    expect(soundPlacement({ ...BASE, x: xFor(0.9) }).pan).toBeCloseTo(0.9, 9);
  });
  it('pins an engine off either edge fully to that side', () => {
    expect(soundPlacement({ ...BASE, x: xFor(3) }).pan).toBe(1);
    expect(soundPlacement({ ...BASE, x: xFor(-3) }).pan).toBe(-1);
  });
  it('keeps an engine behind the camera on its true side', () => {
    const behind = soundPlacement({ ...BASE, x: 5, z: 2 });
    const ahead = soundPlacement({ ...BASE, x: 5, z: -2 });
    expect(behind.pan).toBe(1);
    expect(Math.sign(behind.pan)).toBe(Math.sign(ahead.pan));
    expect(soundPlacement({ ...BASE, x: -5, z: 2 }).pan).toBe(-1);
  });
  it('is continuous across z = 0', () => {
    const a = soundPlacement({ ...BASE, x: 1, z: -1e-3 }).pan;
    const b = soundPlacement({ ...BASE, x: 1, z: 1e-3 }).pan;
    expect(a).toBe(b);
  });
});

describe('distance gain', () => {
  it('is 1 at the closest zoom and the floor at the farthest', () => {
    expect(distanceGain(2, 2, 40)).toBe(1);
    expect(distanceGain(40, 2, 40)).toBe(DISTANCE_FLOOR);
  });
  it('strictly decreases over ten evenly spaced distances', () => {
    let last = Infinity;
    for (let i = 0; i < 10; i += 1) {
      const g = distanceGain(2 + (38 * i) / 9, 2, 40);
      expect(g).toBeLessThan(last);
      last = g;
    }
  });
  it('clamps outside the zoom range', () => {
    expect(distanceGain(0.5, 2, 40)).toBe(1);
    expect(distanceGain(400, 2, 40)).toBe(DISTANCE_FLOOR);
  });
  it('has no off-screen drop for an engine on screen', () => {
    const placed = soundPlacement({ ...BASE, z: -10 });
    expect(placed.gain).toBe(distanceGain(10, 2, 40));
  });
});

describe('offscreenFactor', () => {
  it('is 1 at the edge and OFFSCREEN_GAIN once fully past it', () => {
    expect(offscreenFactor(1, 0, false)).toBe(1);
    expect(offscreenFactor(1 + OFFSCREEN_FADE, 0, false)).toBeCloseTo(OFFSCREEN_GAIN, 12);
    expect(offscreenFactor(5, 0, false)).toBeCloseTo(OFFSCREEN_GAIN, 12);
  });
  it('blends gradually in between', () => {
    const mid = offscreenFactor(1 + OFFSCREEN_FADE / 2, 0, false);
    expect(mid).toBeLessThan(1);
    expect(mid).toBeGreaterThan(OFFSCREEN_GAIN);
  });
  it('drops fully behind the camera', () => {
    expect(offscreenFactor(0, 0, true)).toBe(OFFSCREEN_GAIN);
  });
});

describe('soundPlacement distance floor', () => {
  it('never falls below the floor times the off-screen gain', () => {
    const lowest = DISTANCE_FLOOR * OFFSCREEN_GAIN;
    for (const x of [-500, -5, 0, 5, 500]) {
      for (const y of [-500, 0, 500]) {
        for (const z of [-500, -10, -0.001, 0, 3, 500]) {
          expect(soundPlacement({ ...BASE, x, y, z }).gain).toBeGreaterThanOrEqual(lowest - 1e-12);
        }
      }
    }
  });
});

describe('soundPlacement bad input', () => {
  it('returns the centre at full loudness for NaN in any field', () => {
    for (const key of ['x', 'y', 'z', 'tanHalfFov', 'aspect', 'closest', 'farthest'] as const) {
      expect(soundPlacement({ ...BASE, [key]: NaN })).toEqual({ pan: 0, gain: 1 });
    }
  });
  it('returns the centre at full loudness when farthest <= closest', () => {
    expect(soundPlacement({ ...BASE, closest: 10, farthest: 10 })).toEqual({ pan: 0, gain: 1 });
    expect(soundPlacement({ ...BASE, closest: 10, farthest: 5 })).toEqual({ pan: 0, gain: 1 });
  });
});
