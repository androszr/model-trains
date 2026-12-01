import { describe, expect, it } from 'vitest';
import { returnCrankLength, valveGearPose, type ValveGearGeometry } from './valveGear';
import { crankOffset, QUARTER_TURN, TAU } from './wheels';

const G: ValveGearGeometry = {
  crankRadius: 0.022,
  eccentricRadius: 0.008,
  eccentricLead: QUARTER_TURN,
  pivotAlong: 0.13,
  pivotUp: 0.06,
  linkArm: 0.024,
  rodLength: 0.135,
};
const ANGLES_360 = Array.from({ length: 360 }, (_, i) => (i * TAU) / 360);
const SOME = [0, 0.3, 2, 5];

function allFinite(p: ReturnType<typeof valveGearPose>): boolean {
  return [
    p.crankPin.along, p.crankPin.up, p.eccentricPin.along, p.eccentricPin.up,
    p.returnCrank.along, p.returnCrank.up, p.returnCrank.tilt, p.foot.along, p.foot.up, p.linkAngle,
    p.eccentricRod.along, p.eccentricRod.up, p.eccentricRod.tilt,
  ].every(Number.isFinite);
}

describe('valveGearPose', () => {
  it('puts the eccentric pin on a small circle a quarter-turn ahead of the crank pin', () => {
    for (const t of ANGLES_360) {
      const p = valveGearPose(t, G);
      const e = crankOffset(t + QUARTER_TURN, 0.008);
      expect(Math.hypot(p.eccentricPin.along, p.eccentricPin.up)).toBeCloseTo(0.008, 12);
      expect(p.eccentricPin.along).toBeCloseTo(e.along, 12);
      expect(p.eccentricPin.up).toBeCloseTo(e.up, 12);
    }
    const p0 = valveGearPose(0, G);
    expect(p0.crankPin.along).toBeCloseTo(0.022, 12);
    expect(p0.crankPin.up).toBeCloseTo(0, 12);
    expect(p0.eccentricPin.along).toBeCloseTo(0, 12);
    expect(p0.eccentricPin.up).toBeCloseTo(-0.008, 12);
  });

  it('keeps the return crank its own length and rigid to the wheel', () => {
    const len = returnCrankLength(G);
    expect(len).toBeCloseTo(Math.hypot(0.022, 0.008), 12);
    const tilt0 = valveGearPose(0, G).returnCrank.tilt;
    for (const t of ANGLES_360) {
      const p = valveGearPose(t, G);
      expect(Math.hypot(p.eccentricPin.along - p.crankPin.along, p.eccentricPin.up - p.crankPin.up)).toBeCloseTo(len, 12);
      expect(p.returnCrank.along).toBeCloseTo((p.crankPin.along + p.eccentricPin.along) / 2, 12);
      expect(p.returnCrank.up).toBeCloseTo((p.crankPin.up + p.eccentricPin.up) / 2, 12);
      const r = (((p.returnCrank.tilt - tilt0 + t) % TAU) + TAU) % TAU;
      expect(Math.min(r, TAU - r)).toBeCloseTo(0, 9);
    }
  });

  it('never moves the pivot: the foot stays one arm below it', () => {
    for (const t of ANGLES_360) {
      const p = valveGearPose(t, G);
      expect(Math.hypot(p.foot.along - 0.13, p.foot.up - 0.06)).toBeCloseTo(0.024, 12);
      expect(p.foot.up).toBeLessThan(0.06);
    }
  });

  it('keeps the eccentric rod its length from pin to foot', () => {
    for (const t of ANGLES_360) {
      const p = valveGearPose(t, G);
      expect(Math.hypot(p.foot.along - p.eccentricPin.along, p.foot.up - p.eccentricPin.up)).toBeCloseTo(0.135, 12);
      expect(p.eccentricRod.along).toBeCloseTo((p.eccentricPin.along + p.foot.along) / 2, 12);
      expect(p.eccentricRod.up).toBeCloseTo((p.eccentricPin.up + p.foot.up) / 2, 12);
      expect(p.eccentricRod.tilt).toBeCloseTo(Math.atan2(p.foot.up - p.eccentricPin.up, p.foot.along - p.eccentricPin.along), 12);
    }
  });

  it('swings a bounded amount and really swings', () => {
    for (const t of ANGLES_360) expect(Math.abs(valveGearPose(t, G).linkAngle)).toBeLessThanOrEqual(0.4);
    expect(valveGearPose(3 * QUARTER_TURN, G).linkAngle - valveGearPose(QUARTER_TURN, G).linkAngle).toBeGreaterThan(0.6);
    const rest = valveGearPose(0, G).linkAngle;
    expect(rest).toBeGreaterThan(-0.15);
    expect(rest).toBeLessThan(0);
  });

  it('never flips root between neighbouring angles', () => {
    let prev = valveGearPose(0, G).linkAngle;
    for (let i = 1; i <= 3600; i++) {
      const cur = valveGearPose((i * TAU) / 3600, G).linkAngle;
      expect(Math.abs(cur - prev)).toBeLessThan(0.01);
      prev = cur;
    }
  });

  it('comes back after one whole turn', () => {
    for (const t of SOME) {
      const a = valveGearPose(t + TAU, G);
      const b = valveGearPose(t, G);
      expect(a.linkAngle).toBeCloseTo(b.linkAngle, 9);
      expect(a.foot.along).toBeCloseTo(b.foot.along, 9);
      expect(a.foot.up).toBeCloseTo(b.foot.up, 9);
      expect(a.eccentricRod.tilt).toBeCloseTo(b.eccentricRod.tilt, 9);
      expect(a.returnCrank.along).toBeCloseTo(b.returnCrank.along, 9);
    }
  });

  it('gives a phase of a quarter-turn the same pose as that much more roll', () => {
    for (const t of SOME) {
      const a = valveGearPose(t, G, QUARTER_TURN);
      const b = valveGearPose(t + QUARTER_TURN, G);
      expect(a.linkAngle).toBeCloseTo(b.linkAngle, 12);
      expect(a.foot.along).toBeCloseTo(b.foot.along, 12);
      expect(a.returnCrank.tilt).toBeCloseTo(b.returnCrank.tilt, 12);
      expect(a.eccentricRod.up).toBeCloseTo(b.eccentricRod.up, 12);
    }
  });

  it('gives harmless finite values for nonsense', () => {
    const far = valveGearPose(0, { ...G, rodLength: 0.01 });
    expect(far.linkAngle).toBe(0);
    expect(far.foot.along).toBeCloseTo(0.13, 12);
    expect(far.foot.up).toBeCloseTo(0.036, 12);
    expect(allFinite(far)).toBe(true);
    for (const bad of [{ ...G, linkArm: 0 }, { ...G, linkArm: NaN }, { ...G, pivotAlong: Infinity }]) {
      const p = valveGearPose(1, bad);
      expect(p.linkAngle).toBe(0);
      expect(allFinite(p)).toBe(true);
    }
    const nan = valveGearPose(NaN, G);
    expect(nan.crankPin).toEqual({ along: 0, up: 0 });
    expect(nan.eccentricPin).toEqual({ along: 0, up: 0 });
    expect(Number.isFinite(nan.linkAngle)).toBe(true);
    expect(Math.hypot(nan.foot.along - nan.eccentricPin.along, nan.foot.up - nan.eccentricPin.up)).toBeCloseTo(0.135, 9);
    expect(returnCrankLength({ ...G, crankRadius: NaN })).toBe(0);
  });
});
