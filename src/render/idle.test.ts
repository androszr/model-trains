import { describe, expect, it } from 'vitest';
import { HAND_LIFT, HEAD_BOB, HEAD_HZ, idlePose } from './idle';

describe('idlePose', () => {
  it('has the head at rest at the start and at the end of each nod', () => {
    expect(idlePose(0).headBob).toBeCloseTo(0, 9);
    expect(idlePose(1 / HEAD_HZ).headBob).toBeCloseTo(0, 9);
  });

  it('keeps the head and both hands within their small ranges', () => {
    for (let k = 0; k < 1000; k += 1) {
      const pose = idlePose(k * 0.37);
      expect(Math.abs(pose.headBob)).toBeLessThanOrEqual(HEAD_BOB + 1e-12);
      for (const hand of [pose.leftHand, pose.rightHand]) {
        expect(hand).toBeGreaterThanOrEqual(-1e-12);
        expect(hand).toBeLessThanOrEqual(HAND_LIFT + 1e-12);
      }
    }
  });

  it('alternates the hands: when one lifts the other falls', () => {
    for (let k = 0; k < 50; k += 1) {
      const pose = idlePose(k * 0.123);
      expect(pose.leftHand + pose.rightHand).toBeCloseTo(HAND_LIFT, 9);
    }
  });

  it('gives the same pose for the same second', () => {
    expect(idlePose(12.34)).toEqual(idlePose(12.34));
  });

  it('reads a time that is not a number as the rest pose', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(idlePose(bad)).toEqual({ headBob: 0, leftHand: 0, rightHand: 0 });
    }
  });
});
