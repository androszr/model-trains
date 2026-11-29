import { describe, expect, it } from 'vitest';
import { mainRodPose } from './mainRod';
import { crankOffset, QUARTER_TURN, TAU } from './wheels';

const r = 0.022;
const L = 0.15;

describe('mainRodPose', () => {
  it('is at the front dead centre at rest', () => {
    const p = mainRodPose(0, r, L);
    expect(p.crosshead).toBeCloseTo(L + r, 9);
    expect(p.up).toBeCloseTo(0, 12);
    expect(p.tilt).toBeCloseTo(0, 12);
    expect(p.along).toBeCloseTo(r + L / 2 + 0, 9);
  });

  it('is at the back dead centre half a turn on', () => {
    const p = mainRodPose(TAU / 2, r, L);
    expect(p.crosshead).toBeCloseTo(L - r, 9);
    expect(p.tilt).toBeCloseTo(0, 9);
  });

  it('tilts up with the pin at the bottom', () => {
    const p = mainRodPose(TAU / 4, r, L);
    const reach = Math.sqrt(L * L - r * r);
    expect(p.crosshead).toBeCloseTo(reach, 9);
    expect(p.tilt).toBeCloseTo(Math.atan2(r, reach), 9);
    expect(p.tilt).toBeGreaterThan(0);
    expect(p.up).toBeCloseTo(-r / 2, 9);
  });

  it('tilts down with the pin at the top', () => {
    const down = mainRodPose(TAU / 4, r, L).tilt;
    expect(mainRodPose((3 * TAU) / 4, r, L).tilt).toBeCloseTo(-down, 9);
  });

  it('keeps the rod its length, the stroke and the tilt bounded', () => {
    for (let k = 0; k < 360; k += 1) {
      const a = (k * TAU) / 360;
      const p = mainRodPose(a, r, L);
      const pin = crankOffset(a, r);
      expect(Math.hypot(p.crosshead - pin.along, -pin.up)).toBeCloseTo(L, 9);
      expect(p.crosshead).toBeGreaterThanOrEqual(L - r - 1e-12);
      expect(p.crosshead).toBeLessThanOrEqual(L + r + 1e-12);
      expect(Math.abs(p.tilt)).toBeLessThanOrEqual(Math.asin(r / L) + 1e-12);
    }
  });

  it('returns to the start after a whole turn', () => {
    const a = mainRodPose(0.9, r, L);
    const b = mainRodPose(0.9 + TAU, r, L);
    expect(b.crosshead).toBeCloseTo(a.crosshead, 9);
    expect(b.along).toBeCloseTo(a.along, 9);
    expect(b.up).toBeCloseTo(a.up, 9);
    expect(b.tilt).toBeCloseTo(a.tilt, 9);
  });

  it('treats the phase as a lead', () => {
    for (const a of [0, 0.3, 2, 5]) {
      const x = mainRodPose(a, r, L, QUARTER_TURN);
      const y = mainRodPose(a + QUARTER_TURN, r, L);
      expect(x.crosshead).toBeCloseTo(y.crosshead, 9);
      expect(x.along).toBeCloseTo(y.along, 9);
      expect(x.up).toBeCloseTo(y.up, 9);
      expect(x.tilt).toBeCloseTo(y.tilt, 9);
    }
  });

  it('gives flat values for a rod that cannot reach', () => {
    const zero = { crosshead: 0, along: 0, up: 0, tilt: 0 };
    expect(mainRodPose(1, r, r)).toEqual(zero);
    expect(mainRodPose(1, r, 0.01)).toEqual(zero);
    expect(mainRodPose(1, r, NaN)).toEqual(zero);
    expect(mainRodPose(1, r, Infinity)).toEqual(zero);
  });

  it('lies flat for a bad radius or angle', () => {
    for (const p of [mainRodPose(1, 0, L), mainRodPose(NaN, r, L)]) {
      expect(p.crosshead).toBeCloseTo(L, 12);
      expect(p.along).toBeCloseTo(L / 2, 12);
      expect(p.up).toBeCloseTo(0, 12);
      expect(p.tilt).toBeCloseTo(0, 12);
    }
  });
});
